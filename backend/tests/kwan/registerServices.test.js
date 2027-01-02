// Business rules in liftService, contractorService and userService. The Sequelize models are
// stubbed with jest.spyOn, so these run without a database (CI has none).
const bcrypt = require('bcryptjs')
const { UniqueConstraintError } = require('sequelize')
const sequelize = require('../../src/config')
const { Lift, Contractor, Inspection, Defect, User, DefectEvent } = require('../../src/models')
const liftService = require('../../src/services/liftService')
const contractorService = require('../../src/services/contractorService')
const userService = require('../../src/services/userService')

// Every save runs in a transaction ('tx' here) and writes an audit row (F07.3).
// `audit` is the audit table's create(): each test can check what was logged.
const ADMIN_ACTOR = { sub: 3, role: 'admin' }
let audit
beforeEach(() => {
  jest.spyOn(sequelize, 'transaction').mockImplementation(async (fn) => fn('tx'))
  audit = jest.spyOn(DefectEvent, 'create').mockResolvedValue({})
})
afterEach(() => jest.restoreAllMocks())

// The one audit row written, without the transaction argument
const logged = () => {
  expect(audit).toHaveBeenCalledTimes(1)
  expect(audit.mock.calls[0][1]).toEqual({ transaction: 'tx' }) // same transaction as the change
  return audit.mock.calls[0][0]
}

// A stand-in for a Sequelize instance: plain fields plus update() and get()
function row(fields) {
  const r = { ...fields }
  r.update = jest.fn(async (values) => Object.assign(r, values))
  r.get = () => ({ ...r })
  return r
}

const daysFromToday = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
const LIFT = { id: 7, liftCode: 'LIFT-0427', block: '512', label: 'Lift A', street: 'Hougang Ave 10', town: 'Hougang', postalCode: '530512', contractorId: 1, isActive: true }
const APEX = { id: 1, name: 'Apex Lifts', isActive: true }

describe('liftService', () => {
  function stubActivity({ checks = [], defects = [] } = {}) {
    jest.spyOn(Inspection, 'findAll').mockResolvedValue(checks)
    jest.spyOn(Defect, 'findAll').mockResolvedValue(defects)
  }

  it('lists each lift with its last check (Singapore date) and its open, overdue and to-verify defects', async () => {
    jest.spyOn(Lift, 'findAll').mockResolvedValue([row({ ...LIFT, contractor: APEX })])
    stubActivity({
      checks: [{ liftId: 7, lastSubmittedAt: new Date('2026-11-30T17:30:00Z') }],   // 1:30 am on 1 Dec in Singapore
      defects: [
        { liftId: 7, status: 'open', dueDate: daysFromToday(-2) },
        { liftId: 7, status: 'pending_verification', dueDate: daysFromToday(5) },
      ],
    })
    const [lift] = await liftService.listLifts()
    expect(lift).toEqual({
      ...LIFT, liftName: 'Blk 512 Lift A', contractorName: 'Apex Lifts',
      lastInspectedAt: '2026-12-01', openDefects: 2, overdueDefects: 1, pendingVerification: 1,
    })
  })

  it('shows a never-checked lift with no defects as such', async () => {
    jest.spyOn(Lift, 'findAll').mockResolvedValue([row({ ...LIFT, label: null, contractor: APEX })])
    stubActivity()
    const [lift] = await liftService.listLifts()
    expect(lift).toMatchObject({ liftName: 'Blk 512', lastInspectedAt: null, openDefects: 0, overdueDefects: 0, pendingVerification: 0 })
  })

  it('skips the activity queries when there are no lifts', async () => {
    jest.spyOn(Lift, 'findAll').mockResolvedValue([])
    const inspections = jest.spyOn(Inspection, 'findAll')
    expect(await liftService.listLifts()).toEqual([])
    expect(inspections).not.toHaveBeenCalled()
  })

  describe('createLift', () => {
    const NEW = { liftCode: 'LIFT-1001', block: '221', street: 'Bishan St 23', contractorId: 1 }

    it('refuses a code already in the register', async () => {
      jest.spyOn(Lift, 'findOne').mockResolvedValue({ id: 3 })
      await expect(liftService.createLift(NEW)).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_LIFT_CODE' })
    })

    it('refuses a contractor that is not in the register, or is inactive', async () => {
      jest.spyOn(Lift, 'findOne').mockResolvedValue(null)
      jest.spyOn(Contractor, 'findByPk').mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 1, isActive: false })
      await expect(liftService.createLift(NEW)).rejects.toMatchObject({ status: 422, message: 'Choose a contractor from the register.' })
      await expect(liftService.createLift(NEW)).rejects.toMatchObject({ status: 422, message: 'That contractor is inactive. Choose an active one.' })
    })

    it('turns a code saved by someone else at the same moment into the same 409, and logs nothing', async () => {
      jest.spyOn(Lift, 'findOne').mockResolvedValue(null)
      jest.spyOn(Contractor, 'findByPk').mockResolvedValue(APEX)
      jest.spyOn(Lift, 'create').mockRejectedValue(new UniqueConstraintError({}))
      await expect(liftService.createLift(NEW)).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_LIFT_CODE' })
      expect(audit).not.toHaveBeenCalled()
    })

    it('saves the lift and returns it as the list shows it', async () => {
      jest.spyOn(Lift, 'findOne').mockResolvedValue(null)
      jest.spyOn(Contractor, 'findByPk').mockResolvedValue(APEX)
      const create = jest.spyOn(Lift, 'create').mockResolvedValue({ id: 20, liftCode: 'LIFT-1001' })
      jest.spyOn(Lift, 'findByPk').mockResolvedValue(row({ ...NEW, id: 20, isActive: true, contractor: APEX }))
      stubActivity()
      const lift = await liftService.createLift(NEW, ADMIN_ACTOR)
      expect(create).toHaveBeenCalledWith(NEW, { transaction: 'tx' })
      expect(lift).toMatchObject({ id: 20, liftCode: 'LIFT-1001', contractorName: 'Apex Lifts', openDefects: 0 })
    })

    it('logs who added the lift, in the same transaction', async () => {
      jest.spyOn(Lift, 'findOne').mockResolvedValue(null)
      jest.spyOn(Contractor, 'findByPk').mockResolvedValue(APEX)
      jest.spyOn(Lift, 'create').mockResolvedValue({ id: 20, liftCode: 'LIFT-1001' })
      jest.spyOn(Lift, 'findByPk').mockResolvedValue(row({ ...NEW, id: 20, isActive: true, contractor: APEX }))
      stubActivity()
      await liftService.createLift(NEW, ADMIN_ACTOR)
      expect(logged()).toMatchObject({ actorId: 3, action: 'created', recordType: 'lift', recordId: 20, recordLabel: 'LIFT-1001', defectId: null })
    })
  })

  describe('updateLift', () => {
    it('answers 404 for an unknown lift', async () => {
      jest.spyOn(Lift, 'findByPk').mockResolvedValue(null)
      await expect(liftService.updateLift(99, { block: '1' })).rejects.toMatchObject({ status: 404 })
    })

    it('lets a lift keep the inactive contractor it already has', async () => {
      const lift = row({ ...LIFT, contractor: { id: 1, name: 'Apex Lifts' } })
      jest.spyOn(Lift, 'findByPk').mockResolvedValue(lift)
      jest.spyOn(Contractor, 'findByPk').mockResolvedValue({ id: 1, isActive: false })
      stubActivity()
      await liftService.updateLift(7, { contractorId: 1, block: '513' })
      expect(lift.update).toHaveBeenCalledWith({ contractorId: 1, block: '513' }, { transaction: 'tx' })
    })

    it('refuses to move a lift to an inactive contractor', async () => {
      jest.spyOn(Lift, 'findByPk').mockResolvedValue(row(LIFT))
      jest.spyOn(Contractor, 'findByPk').mockResolvedValue({ id: 4, isActive: false })
      await expect(liftService.updateLift(7, { contractorId: 4 })).rejects.toMatchObject({ status: 422 })
    })

    it('only checks for a clash when the code changes', async () => {
      const lift = row({ ...LIFT, contractor: APEX })
      jest.spyOn(Lift, 'findByPk').mockResolvedValue(lift)
      const findOne = jest.spyOn(Lift, 'findOne')
      stubActivity()
      await liftService.updateLift(7, { liftCode: 'LIFT-0427', isActive: false })
      expect(findOne).not.toHaveBeenCalled()
      expect(lift.isActive).toBe(false)
    })

    describe('audit log', () => {
      it('logs a deactivation as its own action', async () => {
        jest.spyOn(Lift, 'findByPk').mockResolvedValue(row({ ...LIFT, contractor: APEX }))
        stubActivity()
        await liftService.updateLift(7, { isActive: false }, ADMIN_ACTOR)
        expect(logged()).toMatchObject({ actorId: 3, action: 'deactivated', recordType: 'lift', recordId: 7, recordLabel: 'LIFT-0427', note: null })
      })

      it('names the old and new company when a lift moves contractor', async () => {
        jest.spyOn(Lift, 'findByPk').mockResolvedValue(row({ ...LIFT, contractor: APEX }))
        jest.spyOn(Contractor, 'findByPk').mockResolvedValue({ id: 2, isActive: true })
        jest.spyOn(Contractor, 'findAll').mockResolvedValue([APEX, { id: 2, name: 'Summit Elevators' }])
        stubActivity()
        await liftService.updateLift(7, { contractorId: 2, street: 'Hougang Ave 12' }, ADMIN_ACTOR)
        expect(logged()).toMatchObject({
          action: 'updated',
          note: 'Street: Hougang Ave 10 → Hougang Ave 12; Contractor: Apex Lifts → Summit Elevators',
        })
      })

      it('logs nothing when a save changes nothing', async () => {
        jest.spyOn(Lift, 'findByPk').mockResolvedValue(row({ ...LIFT, contractor: APEX }))
        jest.spyOn(Contractor, 'findByPk').mockResolvedValue(APEX)
        stubActivity()
        await liftService.updateLift(7, { block: '512', contractorId: 1, isActive: true }, ADMIN_ACTOR)
        expect(audit).not.toHaveBeenCalled()
      })
    })
  })

  it('exports the register as CSV, quoting commas and defusing spreadsheet formulas', async () => {
    jest.spyOn(Lift, 'findAll').mockResolvedValue([
      row({ ...LIFT, street: 'Hougang Ave 10, Unit "A"', contractor: APEX }),
      row({ ...LIFT, id: 8, liftCode: 'LIFT-0428', label: null, town: '=HYPERLINK("x")', isActive: false, contractor: APEX }),
    ])
    stubActivity({ checks: [{ liftId: 7, lastSubmittedAt: new Date('2026-11-20T03:00:00Z') }] })
    const lines = (await liftService.exportCsv()).split('\n')
    expect(lines[0]).toBe('lift_code,block,lift,street,town,postal_code,contractor,active,last_checked')
    expect(lines[1]).toBe('LIFT-0427,512,Lift A,"Hougang Ave 10, Unit ""A""",Hougang,530512,Apex Lifts,yes,2026-11-20')
    expect(lines[2]).toBe('LIFT-0428,512,,Hougang Ave 10,"\'=HYPERLINK(""x"")",530512,Apex Lifts,no,')
  })

  describe('importLifts', () => {
    const CSV = 'lift_code,block,lift,street,contractor\nlift-1001,221,Lift A,Bishan St 23,apex lifts\nLIFT-0427,512,Lift A,Hougang Ave 10,Apex Lifts'

    beforeEach(() => {
      jest.spyOn(Lift, 'findAll').mockResolvedValue([{ liftCode: 'LIFT-0427' }])
      jest.spyOn(Contractor, 'findAll').mockResolvedValue([APEX])
    })

    it('only checks the file on a dry run, and logs nothing', async () => {
      const bulkCreate = jest.spyOn(Lift, 'bulkCreate')
      const result = await liftService.importLifts({ csv: CSV, dryRun: true })
      expect(result).toMatchObject({ dryRun: true, total: 2, accepted: 1 })
      expect(result.fixes.map((f) => f.field)).toEqual(['lift_code'])
      expect(result.rejected[0].reason).toBe('LIFT-0427 is already in the register')
      expect(bulkCreate).not.toHaveBeenCalled()
      expect(audit).not.toHaveBeenCalled()
    })

    it('logs a saved import as one entry naming the file, the lifts added and the rows skipped', async () => {
      jest.spyOn(Lift, 'bulkCreate').mockResolvedValue([])
      await liftService.importLifts({ csv: CSV, dryRun: false, filename: 'bishan.csv' }, ADMIN_ACTOR)
      expect(logged()).toMatchObject({
        actorId: 3, action: 'imported', recordType: 'import', recordId: null, recordLabel: 'bishan.csv',
        note: 'Added 1 lift: LIFT-1001. 1 row skipped.',
      })
    })

    it('lists the first 20 lift codes of a large import, then how many more', async () => {
      jest.spyOn(Lift, 'findAll').mockResolvedValue([])
      jest.spyOn(Lift, 'bulkCreate').mockResolvedValue([])
      const rows = Array.from({ length: 23 }, (_, i) => `LIFT-${String(3000 + i)},1,,Some St,Apex Lifts`)
      await liftService.importLifts({ csv: ['lift_code,block,lift,street,contractor', ...rows].join('\n'), dryRun: false }, ADMIN_ACTOR)
      const { note, recordLabel } = logged()
      expect(recordLabel).toBe('CSV file')
      expect(note).toMatch(/^Added 23 lifts: LIFT-3000, LIFT-3001, .*LIFT-3019 and 3 more\.$/)
    })

    it('saves only the rows that passed, in one transaction', async () => {
      const bulkCreate = jest.spyOn(Lift, 'bulkCreate').mockResolvedValue([])
      await liftService.importLifts({ csv: CSV, dryRun: false })
      expect(bulkCreate).toHaveBeenCalledWith(
        [{ liftCode: 'LIFT-1001', block: '221', label: 'Lift A', street: 'Bishan St 23', town: null, postalCode: null, contractorId: 1, isActive: true }],
        { transaction: 'tx' },
      )
    })

    it('refuses an unusable file as 422 with its own code', async () => {
      await expect(liftService.importLifts({ csv: 'lift_code\nLIFT-1', dryRun: true })).rejects.toMatchObject({ status: 422, code: 'MISSING_COLUMNS' })
    })

    it('reports lifts added by someone else during the import as 409', async () => {
      jest.spyOn(Lift, 'bulkCreate').mockRejectedValue(new UniqueConstraintError({}))
      await expect(liftService.importLifts({ csv: CSV, dryRun: false })).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_LIFT_CODE' })
    })
  })
})

describe('contractorService', () => {
  it('lists contractors with the number of active lifts each maintains', async () => {
    jest.spyOn(Contractor, 'findAll').mockResolvedValue([row({ ...APEX, contactName: 'Marcus Lim' }), row({ id: 2, name: 'Summit Elevators', isActive: true })])
    jest.spyOn(Lift, 'findAll').mockResolvedValue([{ contractorId: 1, count: '4' }])
    const list = await contractorService.listContractors()
    expect(list).toEqual([
      { id: 1, name: 'Apex Lifts', contactName: 'Marcus Lim', contactEmail: null, contactPhone: null, isActive: true, liftCount: 4 },
      { id: 2, name: 'Summit Elevators', contactName: null, contactEmail: null, contactPhone: null, isActive: true, liftCount: 0 },
    ])
  })

  it('returns a contractor with its lifts', async () => {
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue(row(APEX))
    jest.spyOn(Lift, 'findAll').mockResolvedValue([row({ id: 7, liftCode: 'LIFT-0427', isActive: true }), row({ id: 9, liftCode: 'LIFT-0999', isActive: false })])
    const c = await contractorService.getContractor(1)
    expect(c.liftCount).toBe(1)
    expect(c.lifts.map((l) => l.liftCode)).toEqual(['LIFT-0427', 'LIFT-0999'])
  })

  it('answers 404 for an unknown contractor', async () => {
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue(null)
    await expect(contractorService.getContractor(9)).rejects.toMatchObject({ status: 404 })
  })

  it('refuses a name already used, ignoring case', async () => {
    jest.spyOn(Contractor, 'findOne').mockResolvedValue({ id: 1, name: 'Apex Lifts' })
    await expect(contractorService.createContractor({ name: 'APEX LIFTS' }))
      .rejects.toMatchObject({ status: 409, code: 'DUPLICATE_CONTRACTOR', message: 'Apex Lifts is already in the register.' })
  })

  it('refuses to deactivate a contractor that still maintains active lifts', async () => {
    const apex = row(APEX)
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue(apex)
    jest.spyOn(Lift, 'findAll').mockResolvedValue([{ contractorId: 1, count: '1' }])
    await expect(contractorService.updateContractor(1, { isActive: false }))
      .rejects.toMatchObject({ status: 409, code: 'CONTRACTOR_HAS_LIFTS', message: 'Apex Lifts still maintains 1 active lift. Move them to another contractor first.' })
    expect(apex.update).not.toHaveBeenCalled()
  })

  it('deactivates a contractor with no active lifts', async () => {
    const apex = row(APEX)
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue(apex)
    jest.spyOn(Lift, 'findAll').mockResolvedValue([])
    const result = await contractorService.updateContractor(1, { isActive: false }, ADMIN_ACTOR)
    expect(result).toMatchObject({ isActive: false, liftCount: 0 })
    expect(logged()).toMatchObject({ actorId: 3, action: 'deactivated', recordType: 'contractor', recordId: 1, recordLabel: 'Apex Lifts' })
  })

  it('logs a new contractor', async () => {
    jest.spyOn(Contractor, 'findOne').mockResolvedValue(null)
    jest.spyOn(Contractor, 'create').mockResolvedValue(row({ id: 5, name: 'Skyline Lifts', isActive: true }))
    await contractorService.createContractor({ name: 'Skyline Lifts' }, ADMIN_ACTOR)
    expect(logged()).toMatchObject({ actorId: 3, action: 'created', recordType: 'contractor', recordId: 5, recordLabel: 'Skyline Lifts' })
  })

  it('logs a renamed contractor under its new name, with the old one in the note', async () => {
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue(row({ ...APEX, contactPhone: null }))
    jest.spyOn(Contractor, 'findOne').mockResolvedValue(null)
    jest.spyOn(Lift, 'findAll').mockResolvedValue([])
    await contractorService.updateContractor(1, { name: 'Apex Lift Services', contactPhone: '6123 4501' }, ADMIN_ACTOR)
    expect(logged()).toMatchObject({
      action: 'updated', recordLabel: 'Apex Lift Services',
      note: 'Name: Apex Lifts → Apex Lift Services; Contact phone: (blank) → 6123 4501',
    })
  })

  it('logs nothing when a refused deactivation saves nothing', async () => {
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue(row(APEX))
    jest.spyOn(Lift, 'findAll').mockResolvedValue([{ contractorId: 1, count: '2' }])
    await expect(contractorService.updateContractor(1, { isActive: false }, ADMIN_ACTOR)).rejects.toMatchObject({ status: 409 })
    expect(audit).not.toHaveBeenCalled()
  })
})

describe('userService', () => {
  const ADMIN = { sub: 1, role: 'admin' }

  beforeEach(() => {
    jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed')
  })

  it('creates an account with a hashed one-time password and returns the password once', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue(null)
    const create = jest.spyOn(User, 'create').mockResolvedValue({ id: 9, email: 'ivy@ems.example' })
    jest.spyOn(User, 'findByPk').mockResolvedValue(row({ id: 9, name: 'Ivy Tan', email: 'ivy@ems.example', role: 'inspector', contractorId: null, isActive: true }))
    const user = await userService.createUser({ name: 'Ivy Tan', email: 'ivy@ems.example', role: 'inspector', contractorId: 3 }, ADMIN)

    expect(user.temporaryPassword).toMatch(/^\w{4}-\w{4}-\w{4}-\w{4}$/)
    expect(bcrypt.hash).toHaveBeenCalledWith(user.temporaryPassword, 12)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ password: 'hashed', contractorId: null }), { transaction: 'tx' })   // not a contractor, so no company
    expect(user).not.toHaveProperty('password')
  })

  it('logs a new account with its role and company, and never its password', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue(null)
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue({ id: 2 })
    jest.spyOn(Contractor, 'findAll').mockResolvedValue([{ id: 2, name: 'Summit Elevators' }])
    jest.spyOn(User, 'create').mockResolvedValue({ id: 9, email: 'nora@summit.example' })
    jest.spyOn(User, 'findByPk').mockResolvedValue(row({ id: 9, name: 'Nora', email: 'nora@summit.example', role: 'contractor', contractorId: 2, isActive: true }))
    const user = await userService.createUser({ name: 'Nora', email: 'nora@summit.example', role: 'contractor', contractorId: 2 }, ADMIN)

    const entry = logged()
    expect(entry).toMatchObject({ actorId: 1, action: 'created', recordType: 'user', recordId: 9, recordLabel: 'nora@summit.example', note: 'Role: contractor (Summit Elevators)' })
    expect(JSON.stringify(entry)).not.toContain(user.temporaryPassword)
    expect(JSON.stringify(entry)).not.toContain('hashed')
  })

  it('refuses an email that already has an account', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue({ id: 2 })
    await expect(userService.createUser({ name: 'A', email: 'a@b.com', role: 'inspector' })).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_EMAIL' })
  })

  it('needs a lift company in the register for a contractor account', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue(null)
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue(null)
    await expect(userService.createUser({ name: 'A', email: 'a@b.com', role: 'contractor', contractorId: 99 }))
      .rejects.toMatchObject({ status: 422, code: 'CONTRACTOR_REQUIRED' })
    await expect(userService.createUser({ name: 'A', email: 'a@b.com', role: 'contractor', contractorId: null }))
      .rejects.toMatchObject({ status: 422, code: 'CONTRACTOR_REQUIRED' })
  })

  it('refuses to let an admin deactivate or demote their own account', async () => {
    jest.spyOn(User, 'findByPk').mockResolvedValue(row({ id: 1, role: 'admin', email: 'me@ems.example' }))
    await expect(userService.updateUser(1, { isActive: false }, ADMIN)).rejects.toMatchObject({ status: 409, code: 'CANNOT_DEACTIVATE_SELF' })
    await expect(userService.updateUser(1, { role: 'inspector' }, ADMIN)).rejects.toMatchObject({ status: 409, code: 'CANNOT_CHANGE_OWN_ROLE' })
  })

  it('unlinks the lift company when a contractor account becomes an inspector', async () => {
    const user = row({ id: 5, role: 'contractor', contractorId: 2, email: 'p@summit.example', isActive: true })
    jest.spyOn(User, 'findByPk').mockResolvedValue(user)
    jest.spyOn(Contractor, 'findAll').mockResolvedValue([{ id: 2, name: 'Summit Elevators' }])
    await userService.updateUser(5, { role: 'inspector' }, ADMIN)
    expect(user.update).toHaveBeenCalledWith({ role: 'inspector', contractorId: null }, { transaction: 'tx' })
    expect(logged()).toMatchObject({
      actorId: 1, action: 'updated', recordType: 'user', recordId: 5, recordLabel: 'p@summit.example',
      note: 'Role: contractor → inspector; Lift company: Summit Elevators → (blank)',
    })
  })

  it('keeps a contractor account on its company when only the name changes', async () => {
    const user = row({ id: 5, role: 'contractor', contractorId: 2, email: 'p@summit.example', isActive: true })
    jest.spyOn(User, 'findByPk').mockResolvedValue(user)
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue({ id: 2 })
    await userService.updateUser(5, { name: 'Priya N.' }, ADMIN)
    expect(user.update).toHaveBeenCalledWith({ name: 'Priya N.', role: 'contractor', contractorId: 2 }, { transaction: 'tx' })
  })

  it('logs a deactivated account as its own action', async () => {
    const user = row({ id: 4, name: 'Darren Ong', role: 'inspector', contractorId: null, email: 'darren@ems.example', isActive: true })
    jest.spyOn(User, 'findByPk').mockResolvedValue(user)
    await userService.updateUser(4, { isActive: false }, ADMIN)
    expect(logged()).toMatchObject({ actorId: 1, action: 'deactivated', recordType: 'user', recordId: 4, note: null })
  })

  it('answers 404 for an unknown account', async () => {
    jest.spyOn(User, 'findByPk').mockResolvedValue(null)
    await expect(userService.updateUser(99, { name: 'A' }, ADMIN)).rejects.toMatchObject({ status: 404 })
  })
})
