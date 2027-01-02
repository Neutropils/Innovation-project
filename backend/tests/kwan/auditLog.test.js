// F07.3 Audit logging: auditService (logEvent, describeUpdate, listEvents) and
// GET /api/audit-events. Models are stubbed with jest.spyOn, so no database is needed.
const { Op } = require('sequelize')
const request = require('supertest')
const jwt = require('jsonwebtoken')
const { DefectEvent, Defect } = require('../../src/models')
const auditService = require('../../src/services/auditService')

process.env.DEV_JWT_SECRET = process.env.DEV_JWT_SECRET || 'test-secret'
const app = require('../../src')

const as = (role) => ({
  Authorization: `Bearer ${jwt.sign({ sub: 3, name: 'Aisha', email: 'a@ems.example', role, contractorId: role === 'contractor' ? 1 : null }, process.env.DEV_JWT_SECRET)}`,
})

afterEach(() => jest.restoreAllMocks())

describe('logEvent', () => {
  let create
  beforeEach(() => { create = jest.spyOn(DefectEvent, 'create').mockResolvedValue({}) })

  it('keeps the old contract: a call with only defectId is a defect event for that defect', async () => {
    await auditService.logEvent({ defectId: 12, actorId: 1, action: 'status_change', fromStatus: 'open', toStatus: 'acknowledged' }, { transaction: 'tx' })
    expect(create).toHaveBeenCalledWith({
      defectId: 12, actorId: 1, action: 'status_change', fromStatus: 'open', toStatus: 'acknowledged', note: null,
      recordType: 'defect', recordId: 12, recordLabel: null,
    }, { transaction: 'tx' })
  })

  it('records any other record by type, id and name, with no defect', async () => {
    await auditService.logEvent({ actorId: 3, action: 'created', recordType: 'lift', recordId: 7, recordLabel: 'LIFT-0427' })
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ defectId: null, recordType: 'lift', recordId: 7, recordLabel: 'LIFT-0427' }), { transaction: undefined })
  })

  it('stores a system action with no actor', async () => {
    await auditService.logEvent({ defectId: 5, action: 'created' })
    expect(create.mock.calls[0][0].actorId).toBeNull()
  })
})

describe('DefectEvent model', () => {
  it('gives a defect event written directly (as the seed does) its defect as the record', async () => {
    const event = DefectEvent.build({ defectId: 8, action: 'created', toStatus: 'open' })
    await event.validate()
    expect(event.recordType).toBe('defect')
    expect(event.recordId).toBe(8)
  })

  it('refuses a record type outside the list', async () => {
    await expect(DefectEvent.build({ action: 'created', recordType: 'password' }).validate()).rejects.toThrow()
  })
})

describe('describeUpdate', () => {
  const FIELDS = { street: 'Street', town: 'Town', contractorId: 'Contractor' }
  const BEFORE = { street: 'Hougang Ave 10', town: null, contractorId: 1, isActive: true }

  it('returns null when nothing changed, including blank vs null and 1 vs "1"', () => {
    expect(auditService.describeUpdate(BEFORE, { street: 'Hougang Ave 10', town: '', contractorId: '1', isActive: true }, FIELDS)).toBeNull()
  })

  it('lists each changed field as "Label: old → new", with (blank) for an empty value', () => {
    expect(auditService.describeUpdate(BEFORE, { street: 'Hougang Ave 12', town: 'Hougang' }, FIELDS))
      .toEqual({ action: 'updated', note: 'Street: Hougang Ave 10 → Hougang Ave 12; Town: (blank) → Hougang' })
  })

  it('ignores fields that were not sent', () => {
    expect(auditService.describeUpdate(BEFORE, { town: 'Hougang' }, FIELDS).note).toBe('Town: (blank) → Hougang')
  })

  it('makes deactivating and reactivating the action itself', () => {
    expect(auditService.describeUpdate(BEFORE, { isActive: false }, FIELDS)).toEqual({ action: 'deactivated', note: null })
    expect(auditService.describeUpdate({ ...BEFORE, isActive: false }, { isActive: true, street: 'X' }, FIELDS))
      .toEqual({ action: 'reactivated', note: 'Street: Hougang Ave 10 → X' })
  })

  it('shows values through the format function, e.g. a company name for an id', () => {
    const names = new Map([[1, 'Apex Lifts'], [2, 'Summit Elevators']])
    const event = auditService.describeUpdate(BEFORE, { contractorId: 2 }, FIELDS, (field, v) => (field === 'contractorId' ? names.get(v) : v))
    expect(event.note).toBe('Contractor: Apex Lifts → Summit Elevators')
  })
})

describe('listEvents', () => {
  const AT = new Date('2027-01-02T02:15:00Z')
  const DEFECT_EVENT = {
    id: 40, createdAt: AT, action: 'status_change', recordType: 'defect', recordId: 12, recordLabel: null, defectId: 12,
    fromStatus: 'open', toStatus: 'acknowledged', note: null,
    actor: { id: 2, name: 'Marcus Lim', role: 'contractor' }, defect: { id: 12, lift: { liftCode: 'LIFT-0427' } },
  }
  const LIFT_EVENT = {
    id: 41, createdAt: AT, action: 'deactivated', recordType: 'lift', recordId: 7, recordLabel: 'LIFT-0428', defectId: null,
    fromStatus: null, toStatus: null, note: null, actor: null, defect: null,
  }
  let find
  beforeEach(() => {
    find = jest.spyOn(DefectEvent, 'findAndCountAll').mockResolvedValue({ rows: [DEFECT_EVENT, LIFT_EVENT], count: 45 })
  })
  const query = () => find.mock.calls[0][0]

  it('returns a page, newest first, with who, when, what and which record', async () => {
    const result = await auditService.listEvents({ page: 2, pageSize: 20 })
    expect(query()).toMatchObject({ order: [['createdAt', 'DESC'], ['id', 'DESC']], limit: 20, offset: 20 })
    expect(result).toEqual({
      total: 45, page: 2, pageSize: 20,
      items: [
        {
          id: 40, at: AT, action: 'status_change', recordType: 'defect', recordId: 12, recordLabel: 'DEF-000012', liftCode: 'LIFT-0427',
          actor: { id: 2, name: 'Marcus Lim', role: 'contractor' }, fromStatus: 'open', toStatus: 'acknowledged', note: null,
        },
        {
          id: 41, at: AT, action: 'deactivated', recordType: 'lift', recordId: 7, recordLabel: 'LIFT-0428', liftCode: null,
          actor: null, fromStatus: null, toStatus: null, note: null,
        },
      ],
    })
  })

  it('filters by record type', async () => {
    await auditService.listEvents({ recordType: 'user' })
    expect(query().where).toEqual({ recordType: 'user' })
  })

  it('treats from and to as whole Singapore days', async () => {
    await auditService.listEvents({ from: '2027-01-02', to: '2027-01-03' })
    const range = query().where.createdAt
    expect(range[Op.gte].toISOString()).toBe('2027-01-01T16:00:00.000Z')   // midnight 2 Jan in Singapore
    expect(range[Op.lt].toISOString()).toBe('2027-01-03T16:00:00.000Z')    // midnight after 3 Jan
  })

  it('finds a defect by its code, with or without the zeros', async () => {
    await auditService.listEvents({ q: 'DEF-000012' })
    expect(query().where).toEqual({ defectId: 12 })
    find.mockClear()
    await auditService.listEvents({ q: 'def-12' })
    expect(query().where).toEqual({ defectId: 12 })
  })

  it('matches other text against the record name, note, actor and the lift of a defect', async () => {
    jest.spyOn(Defect, 'findAll').mockResolvedValue([{ id: 12 }, { id: 15 }])
    await auditService.listEvents({ q: 'LIFT-0427' })
    const like = { [Op.iLike]: '%LIFT-0427%' }
    expect(query().where[Op.or]).toEqual([{ recordLabel: like }, { note: like }, { '$actor.name$': like }, { defectId: [12, 15] }])
  })

  it('escapes % and _ so they are searched for literally', async () => {
    jest.spyOn(Defect, 'findAll').mockResolvedValue([])
    await auditService.listEvents({ q: '50%_off' })
    expect(query().where[Op.or][0]).toEqual({ recordLabel: { [Op.iLike]: '%50\\%\\_off%' } })
    expect(query().where[Op.or]).toHaveLength(3) // no defect ids to add
  })
})

describe('GET /api/audit-events', () => {
  it('needs a login', async () => {
    expect((await request(app).get('/api/audit-events')).status).toBe(401)
  })

  it.each(['inspector', 'contractor', 'member'])('is refused to a %s (admin only)', async (role) => {
    expect((await request(app).get('/api/audit-events').set(as(role))).status).toBe(403)
  })

  it('passes the checked filters on, with paging defaults', async () => {
    const list = jest.spyOn(auditService, 'listEvents').mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 30 })
    const res = await request(app).get('/api/audit-events?recordType=lift&from=2027-01-01&to=2027-01-02&q=%20LIFT-0427%20&junk=1').set(as('admin'))
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true, data: { items: [], total: 0, page: 1, pageSize: 30 } })
    expect(list).toHaveBeenCalledWith({ recordType: 'lift', from: '2027-01-01', to: '2027-01-02', q: 'LIFT-0427', page: 1, pageSize: 30 })
  })

  it('refuses an unknown record type, a bad date and a range that ends before it starts (422)', async () => {
    const list = jest.spyOn(auditService, 'listEvents')
    const bad = await request(app).get('/api/audit-events?recordType=password&from=2-1-2027').set(as('admin'))
    expect(bad.status).toBe(422)
    expect(bad.body.code).toBe('VALIDATION_ERROR')
    expect(bad.body.message).toContain('Record type must be one of: defect, lift, contractor, user, import')
    expect(bad.body.message).toContain('From must be a date like 2027-01-31')

    const backwards = await request(app).get('/api/audit-events?from=2027-01-05&to=2027-01-01').set(as('admin'))
    expect(backwards.status).toBe(422)
    expect(backwards.body.message).toBe('To must be on or after From')
    expect(list).not.toHaveBeenCalled()
  })

  it('refuses a page size over 100', async () => {
    expect((await request(app).get('/api/audit-events?pageSize=500').set(as('admin'))).status).toBe(422)
  })
})
