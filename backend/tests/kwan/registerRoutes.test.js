// Lift, contractor and user endpoints: login, roles, validation and response shapes.
// Services are mocked - their rules are tested in registerServices.test.js.
jest.mock('../../src/services/liftService')
jest.mock('../../src/services/contractorService')
jest.mock('../../src/services/userService')
const request = require('supertest')
const jwt = require('jsonwebtoken')
const liftService = require('../../src/services/liftService')
const contractorService = require('../../src/services/contractorService')
const userService = require('../../src/services/userService')
const { appError } = require('../../src/utils')

process.env.DEV_JWT_SECRET = process.env.DEV_JWT_SECRET || 'test-secret'
const app = require('../../src')

const tokenFor = (role, sub = 1) =>
  jwt.sign({ sub, name: 'Test', email: 't@example.com', role, contractorId: role === 'contractor' ? 2 : null }, process.env.DEV_JWT_SECRET)
const as = (role) => ({ Authorization: `Bearer ${tokenFor(role)}` })

const LIFT = { id: 7, liftCode: 'LIFT-0427', block: '512', label: 'Lift A', street: 'Hougang Ave 10', contractorId: 1, isActive: true }
const VALID_LIFT = { liftCode: 'lift-0427', block: '512', label: 'Lift A', street: 'Hougang Ave 10', town: '', postalCode: '530512', contractorId: '1', isActive: true }

afterEach(() => jest.clearAllMocks())

// The signed-in admin, passed on to each service so the audit log records who made the change (F07.3)
const SIGNED_IN_ADMIN = expect.objectContaining({ sub: 1, role: 'admin' })

// [method, path, an allowed role, a refused role]
describe.each([
  ['get', '/api/lifts', 'inspector', 'contractor'],
  ['get', '/api/lifts/export', 'admin', 'inspector'],
  ['post', '/api/lifts/import', 'admin', 'inspector'],
  ['get', '/api/lifts/1', 'inspector', 'member'],
  ['post', '/api/lifts', 'admin', 'inspector'],
  ['patch', '/api/lifts/1', 'admin', 'inspector'],
  ['get', '/api/contractors', 'inspector', 'contractor'],
  ['get', '/api/contractors/1', 'admin', 'member'],
  ['post', '/api/contractors', 'admin', 'inspector'],
  ['patch', '/api/contractors/1', 'admin', 'inspector'],
  ['get', '/api/users', 'admin', 'inspector'],
  ['post', '/api/users', 'admin', 'inspector'],
  ['patch', '/api/users/1', 'admin', 'contractor'],
])('%s %s', (method, path, allowed, refused) => {
  it('needs a login', async () => {
    expect((await request(app)[method](path)).status).toBe(401)
  })

  it(`refuses a ${refused}`, async () => {
    const res = await request(app)[method](path).set(as(refused))
    expect(res.status).toBe(403)
  })

  it(`is built for a ${allowed}`, async () => {
    const res = await request(app)[method](path).set(as(allowed))
    expect(res.status).not.toBe(501)
  })
})

describe('lifts', () => {
  it('lists lifts and passes the search on', async () => {
    liftService.listLifts.mockResolvedValue([LIFT])
    const res = await request(app).get('/api/lifts?q=hougang').set(as('inspector'))
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true, data: [LIFT] })
    expect(liftService.listLifts).toHaveBeenCalledWith({ q: 'hougang' })
  })

  it('creates a lift from cleaned-up form values', async () => {
    liftService.createLift.mockResolvedValue(LIFT)
    const res = await request(app).post('/api/lifts').set(as('admin')).send({ ...VALID_LIFT, extra: 'ignored' })
    expect(res.status).toBe(201)
    expect(res.body.data).toEqual(LIFT)
    expect(liftService.createLift).toHaveBeenCalledWith({
      liftCode: 'LIFT-0427', block: '512', label: 'Lift A', street: 'Hougang Ave 10', town: null, postalCode: '530512', contractorId: 1, isActive: true,
    }, SIGNED_IN_ADMIN)
  })

  it('refuses a lift with a bad code, no street and no contractor (422, every problem listed)', async () => {
    const res = await request(app).post('/api/lifts').set(as('admin')).send({ ...VALID_LIFT, liftCode: 'L1', street: ' ', contractorId: '' })
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('VALIDATION_ERROR')
    expect(res.body.message).toContain('Lift code must look like LIFT-0000')
    expect(res.body.message).toContain('Street is required')
    expect(res.body.message).toContain('Choose a contractor from the register')
    expect(liftService.createLift).not.toHaveBeenCalled()
  })

  it('refuses a postal code that is not 6 digits', async () => {
    const res = await request(app).post('/api/lifts').set(as('admin')).send({ ...VALID_LIFT, postalCode: '5305' })
    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Postal code must be 6 digits')
  })

  it('passes on a duplicate code as 409 DUPLICATE_LIFT_CODE (the form marks the field)', async () => {
    liftService.createLift.mockRejectedValue(appError(409, 'DUPLICATE_LIFT_CODE', 'LIFT-0427 is already in the register.'))
    const res = await request(app).post('/api/lifts').set(as('admin')).send(VALID_LIFT)
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ success: false, code: 'DUPLICATE_LIFT_CODE', message: 'LIFT-0427 is already in the register.' })
  })

  it('updates only the fields sent', async () => {
    liftService.updateLift.mockResolvedValue({ ...LIFT, isActive: false })
    const res = await request(app).patch('/api/lifts/7').set(as('admin')).send({ isActive: false })
    expect(res.status).toBe(200)
    expect(liftService.updateLift).toHaveBeenCalledWith(7, { isActive: false }, SIGNED_IN_ADMIN)
  })

  it('refuses to blank out a required field on update', async () => {
    const res = await request(app).patch('/api/lifts/7').set(as('admin')).send({ block: '' })
    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Block is required')
  })

  it('answers 404 for a lift that does not exist, or an id that is not a number', async () => {
    liftService.getLift.mockRejectedValue(appError(404, 'NOT_FOUND', 'That lift is not in the register.'))
    expect((await request(app).get('/api/lifts/999').set(as('inspector'))).status).toBe(404)
    const bad = await request(app).get('/api/lifts/abc').set(as('inspector'))
    expect(bad.status).toBe(404)
    expect(liftService.getLift).toHaveBeenCalledTimes(1)
  })

  it('exports the register as a CSV download', async () => {
    liftService.exportCsv.mockResolvedValue('lift_code,block\nLIFT-0427,512')
    const res = await request(app).get('/api/lifts/export').set(as('admin'))
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/text\/csv/)
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="lifts-\d{8}\.csv"/)
    expect(res.text).toBe('lift_code,block\nLIFT-0427,512')
  })

  it('checks an import file without saving by default', async () => {
    liftService.importLifts.mockResolvedValue({ dryRun: true, total: 1, accepted: 1, ready: [], fixes: [], rejected: [] })
    const res = await request(app).post('/api/lifts/import').set(as('admin')).send({ filename: 'lifts.csv', csv: 'lift_code\nLIFT-1' })
    expect(res.status).toBe(200)
    expect(liftService.importLifts).toHaveBeenCalledWith({ filename: 'lifts.csv', csv: 'lift_code\nLIFT-1', dryRun: true }, SIGNED_IN_ADMIN)
  })

  it('refuses an import with no file', async () => {
    const res = await request(app).post('/api/lifts/import').set(as('admin')).send({ dryRun: false })
    expect(res.status).toBe(422)
    expect(liftService.importLifts).not.toHaveBeenCalled()
  })

  it('takes an import larger than the old 100kb body limit', async () => {
    liftService.importLifts.mockResolvedValue({ dryRun: true, total: 0, accepted: 0, ready: [], fixes: [], rejected: [] })
    const csv = `lift_code,block,street,contractor\n${'LIFT-0001,1,Some Street 1,Apex Lifts\n'.repeat(4000)}`
    expect(csv.length).toBeGreaterThan(100 * 1024)
    const res = await request(app).post('/api/lifts/import').set(as('admin')).send({ csv })
    expect(res.status).toBe(200)
  })

  it('hides unexpected errors behind a plain 500', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    liftService.listLifts.mockRejectedValue(new Error('connection refused'))
    const res = await request(app).get('/api/lifts').set(as('admin'))
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ success: false, code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' })
  })
})

describe('contractors', () => {
  it('lists contractors', async () => {
    contractorService.listContractors.mockResolvedValue([{ id: 1, name: 'Apex Lifts', liftCount: 4 }])
    const res = await request(app).get('/api/contractors').set(as('inspector'))
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
  })

  it('creates a contractor with blank contact boxes stored as null', async () => {
    contractorService.createContractor.mockResolvedValue({ id: 5, name: 'Skyline Lifts' })
    const res = await request(app).post('/api/contractors').set(as('admin'))
      .send({ name: ' Skyline Lifts ', contactName: '', contactEmail: '', contactPhone: '', isActive: true })
    expect(res.status).toBe(201)
    expect(contractorService.createContractor).toHaveBeenCalledWith({
      name: 'Skyline Lifts', contactName: null, contactEmail: null, contactPhone: null, isActive: true,
    }, SIGNED_IN_ADMIN)
  })

  it('refuses a bad email and phone number', async () => {
    const res = await request(app).post('/api/contractors').set(as('admin')).send({ name: 'Skyline', contactEmail: 'nope', contactPhone: '12' })
    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Enter a valid email address, Enter a valid phone number')
  })

  it('passes on "still has lifts" when deactivating', async () => {
    contractorService.updateContractor.mockRejectedValue(appError(409, 'CONTRACTOR_HAS_LIFTS', 'Apex Lifts still maintains 4 active lifts.'))
    const res = await request(app).patch('/api/contractors/1').set(as('admin')).send({ isActive: false })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('CONTRACTOR_HAS_LIFTS')
    expect(contractorService.updateContractor).toHaveBeenCalledWith(1, { isActive: false }, SIGNED_IN_ADMIN)
  })

  it('answers 404 for an unknown contractor', async () => {
    contractorService.getContractor.mockRejectedValue(appError(404, 'NOT_FOUND', 'That contractor is not in the register.'))
    const res = await request(app).get('/api/contractors/99').set(as('admin'))
    expect(res.status).toBe(404)
  })
})

describe('users', () => {
  it('creates an account and returns its one-time password', async () => {
    userService.createUser.mockResolvedValue({ id: 9, name: 'Ivy Tan', email: 'ivy@ems.example', role: 'inspector', temporaryPassword: 'abcd-efgh-jkmn-pqrs' })
    const res = await request(app).post('/api/users').set(as('admin')).send({ name: 'Ivy Tan', email: ' IVY@EMS.example ', role: 'inspector', contractorId: '' })
    expect(res.status).toBe(201)
    expect(res.body.data.temporaryPassword).toBe('abcd-efgh-jkmn-pqrs')
    expect(userService.createUser).toHaveBeenCalledWith({ name: 'Ivy Tan', email: 'ivy@ems.example', role: 'inspector', contractorId: null, isActive: true }, SIGNED_IN_ADMIN)
  })

  it('refuses the member role and a bad email', async () => {
    const res = await request(app).post('/api/users').set(as('admin')).send({ name: 'X', email: 'x', role: 'member' })
    expect(res.status).toBe(422)
    expect(res.body.message).toContain('Choose a role')
    expect(res.body.message).toContain('Enter a valid email address')
  })

  it('passes the signed-in admin to the service so it can refuse self-deactivation', async () => {
    userService.updateUser.mockRejectedValue(appError(409, 'CANNOT_DEACTIVATE_SELF', 'You can’t deactivate the account you’re signed in with.'))
    const res = await request(app).patch('/api/users/1').set(as('admin')).send({ isActive: false })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('CANNOT_DEACTIVATE_SELF')
    expect(userService.updateUser).toHaveBeenCalledWith(1, { isActive: false }, expect.objectContaining({ sub: 1, role: 'admin' }))
  })

  it('answers 404 for an id that is not a number', async () => {
    const res = await request(app).patch('/api/users/x').set(as('admin')).send({ name: 'A' })
    expect(res.status).toBe(404)
    expect(userService.updateUser).not.toHaveBeenCalled()
  })
})
