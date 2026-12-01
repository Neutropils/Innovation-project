// Business rules in liftService, contractorService and userService. The Sequelize models are
// stubbed with jest.spyOn, so these run without a database (CI has none).
const bcrypt = require('bcryptjs')
const { UniqueConstraintError } = require('sequelize')
const sequelize = require('../../src/config')
const { Lift, Contractor, Inspection, Defect, User } = require('../../src/models')
const liftService = require('../../src/services/liftService')
const contractorService = require('../../src/services/contractorService')
const userService = require('../../src/services/userService')

afterEach(() => jest.restoreAllMocks())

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

    it('turns a code saved by someone else at the same moment into the same 409', async () => {
      jest.spyOn(Lift, 'findOne').mockResolvedValue(null)
      jest.spyOn(Contractor, 'findByPk').mockResolvedValue(APEX)
      jest.spyOn(Lift, 'create').mockRejectedValue(new UniqueConstraintError({}))
      await expect(liftService.createLift(NEW)).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_LIFT_CODE' })
    })

    it('saves the lift and returns it as the list shows it', async () => {
      jest.spyOn(Lift, 'findOne').mockResolvedValue(null)
      jest.spyOn(Contractor, 'findByPk').mockResolvedValue(APEX)
      const create = jest.spyOn(Lift, 'create').mockResolvedValue({ id: 20 })
      jest.spyOn(Lift, 'findByPk').mockResolvedValue(row({ ...NEW, id: 20, isActive: true, contractor: APEX }))
      stubActivity()
      const lift = await liftService.createLift(NEW)
      expect(create).toHaveBeenCalledWith(NEW)
      expect(lift).toMatchObject({ id: 20, liftCode: 'LIFT-1001', contractorName: 'Apex Lifts', openDefects: 0 })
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
      expect(lift.update).toHaveBeenCalledWith({ contractorId: 1, block: '513' })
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
      jest.spyOn(sequelize, 'transaction').mockImplementation(async (fn) => fn('tx'))
      jest.spyOn(Lift, 'findAll').mockResolvedValue([{ liftCode: 'LIFT-0427' }])
      jest.spyOn(Contractor, 'findAll').mockResolvedValue([APEX])
    })

    it('only checks the file on a dry run', async () => {
      const bulkCreate = jest.spyOn(Lift, 'bulkCreate')
      const result = await liftService.importLifts({ csv: CSV, dryRun: true })
      expect(result).toMatchObject({ dryRun: true, total: 2, accepted: 1 })
      expect(result.fixes.map((f) => f.field)).toEqual(['lift_code'])
      expect(result.rejected[0].reason).toBe('LIFT-0427 is already in the register')
      expect(bulkCreate).not.toHaveBeenCalled()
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
    const result = await contractorService.updateContractor(1, { isActive: false })
    expect(result).toMatchObject({ isActive: false, liftCount: 0 })
  })
})

describe('userService', () => {
  const ADMIN = { sub: 1, role: 'admin' }

  beforeEach(() => {
    jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed')
  })

  it('creates an account with a hashed one-time password and returns the password once', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue(null)
    const create = jest.spyOn(User, 'create').mockResolvedValue({ id: 9 })
    jest.spyOn(User, 'findByPk').mockResolvedValue(row({ id: 9, name: 'Ivy Tan', email: 'ivy@ems.example', role: 'inspector', contractorId: null, isActive: true }))
    const user = await userService.createUser({ name: 'Ivy Tan', email: 'ivy@ems.example', role: 'inspector', contractorId: 3 })

    expect(user.temporaryPassword).toMatch(/^\w{4}-\w{4}-\w{4}-\w{4}$/)
    expect(bcrypt.hash).toHaveBeenCalledWith(user.temporaryPassword, 12)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ password: 'hashed', contractorId: null }))   // not a contractor, so no company
    expect(user).not.toHaveProperty('password')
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
    await userService.updateUser(5, { role: 'inspector' }, ADMIN)
    expect(user.update).toHaveBeenCalledWith({ role: 'inspector', contractorId: null })
  })

  it('keeps a contractor account on its company when only the name changes', async () => {
    const user = row({ id: 5, role: 'contractor', contractorId: 2, email: 'p@summit.example', isActive: true })
    jest.spyOn(User, 'findByPk').mockResolvedValue(user)
    jest.spyOn(Contractor, 'findByPk').mockResolvedValue({ id: 2 })
    await userService.updateUser(5, { name: 'Priya N.' }, ADMIN)
    expect(user.update).toHaveBeenCalledWith({ name: 'Priya N.', role: 'contractor', contractorId: 2 })
  })

  it('answers 404 for an unknown account', async () => {
    jest.spyOn(User, 'findByPk').mockResolvedValue(null)
    await expect(userService.updateUser(99, { name: 'A' }, ADMIN)).rejects.toMatchObject({ status: 404 })
  })
})
