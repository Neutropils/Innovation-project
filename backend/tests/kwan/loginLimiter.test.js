// F07.4: repeated wrong passwords on POST /api/auth/login are slowed down.
const request = require('supertest')
const bcrypt = require('bcryptjs')

jest.mock('../../src/models', () => ({
  User: { findOne: jest.fn() },
  ROLES: ['admin', 'inspector', 'contractor', 'member'],
}))
const { User } = require('../../src/models')
const { resetLoginLimiter, MAX_FAILURES, WINDOW_MS } = require('../../src/middleware/loginLimiter')

process.env.DEV_JWT_SECRET = process.env.DEV_JWT_SECRET || 'test-secret'
const app = require('../../src')

const PASSWORD_HASH = bcrypt.hashSync('correct-horse', 4)
const user = () => ({ id: 7, name: 'Ivy', email: 'ivy@ems.example', role: 'inspector', isActive: true, password: PASSWORD_HASH, update: jest.fn() })
const login = (email, password) => request(app).post('/api/auth/login').send({ email, password })

beforeEach(() => {
  resetLoginLimiter()
  User.findOne.mockImplementation(async () => user())
})
afterEach(() => jest.restoreAllMocks())

async function failTimes(n, email = 'ivy@ems.example') {
  for (let i = 0; i < n; i++) expect((await login(email, 'wrong-guess')).status).toBe(401)
}

describe('login limiter', () => {
  it(`allows ${MAX_FAILURES} wrong passwords, then refuses even the right one with 429`, async () => {
    await failTimes(MAX_FAILURES)
    const res = await login('ivy@ems.example', 'correct-horse')
    expect(res.status).toBe(429)
    expect(res.body).toEqual({ success: false, code: 'TOO_MANY_ATTEMPTS', message: 'Too many failed sign-ins. Try again in 15 minutes.' })
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(14 * 60)
  })

  it('does not check the password at all while locked, so guessing gains nothing', async () => {
    await failTimes(MAX_FAILURES)
    User.findOne.mockClear()
    await login('ivy@ems.example', 'correct-horse')
    expect(User.findOne).not.toHaveBeenCalled()
  })

  it('counts each email separately, ignoring letter case', async () => {
    await failTimes(MAX_FAILURES, 'Ivy@EMS.example')
    expect((await login('ivy@ems.example', 'correct-horse')).status).toBe(429)
    expect((await login('darren@ems.example', 'correct-horse')).status).toBe(200)
  })

  it('starts counting again after a successful sign-in', async () => {
    await failTimes(MAX_FAILURES - 1)
    expect((await login('ivy@ems.example', 'correct-horse')).status).toBe(200)
    await failTimes(MAX_FAILURES - 1)
    expect((await login('ivy@ems.example', 'correct-horse')).status).toBe(200)
  })

  it('lets the person try again once the 15 minutes are over', async () => {
    const start = Date.now()
    const now = jest.spyOn(Date, 'now').mockReturnValue(start)
    await failTimes(MAX_FAILURES)
    now.mockReturnValue(start + WINDOW_MS + 1000)
    expect((await login('ivy@ems.example', 'correct-horse')).status).toBe(200)
  })

  it('does not count answers that are not a wrong password (e.g. a missing field)', async () => {
    for (let i = 0; i < MAX_FAILURES + 2; i++) {
      expect((await request(app).post('/api/auth/login').send({ email: 'ivy@ems.example' })).status).toBe(422)
    }
    expect((await login('ivy@ems.example', 'correct-horse')).status).toBe(200)
  })
})
