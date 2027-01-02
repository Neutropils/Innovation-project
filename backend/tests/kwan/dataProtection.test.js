// F07.4 Data protection: "Unauthorised users cannot retrieve protected records through the
// interface or API." Models are stubbed with jest.spyOn, so no database is needed.
const request = require('supertest')
const jwt = require('jsonwebtoken')
const sequelize = require('../../src/config')
const { User, DefectEvent } = require('../../src/models')
const userService = require('../../src/services/userService')
const tokenService = require('../../src/services/tokenService')
const sessionService = require('../../src/services/sessionService')

process.env.DEV_JWT_SECRET = process.env.DEV_JWT_SECRET || 'test-secret'
const app = require('../../src')

const claims = (role = 'admin', sub = 5) => ({ sub, name: 'Test', email: 't@ems.example', role, contractorId: null })
const bearer = (token) => ({ Authorization: `Bearer ${token}` })
const tokenFor = (role, sub, options) => jwt.sign(claims(role, sub), process.env.DEV_JWT_SECRET, options)

afterEach(() => {
  jest.restoreAllMocks()
  sessionService.clearRevocations()
})

// ─── Every route is guarded ───────────────────────────────────────────────────

// Walks Express's routing table: every route under /api, with its handler chain
function allRoutes() {
  const found = []
  const walk = (stack, prefix) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods)) {
          found.push({ name: `${method.toUpperCase()} ${prefix}${layer.route.path}`, handlers: layer.route.stack.map((l) => l.handle) })
        }
      } else if (layer.name === 'router' && layer.handle.stack) {
        // The mount path of a nested router, read back from its pattern, e.g. /api/lifts
        const mount = layer.regexp.source.replace(/\\\//g, '/').replace(/^\^/, '').replace(/\/\?\(\?=\/\|\$\)$/, '').replace(/\?\(\?=.*$/, '')
        walk(layer.handle.stack, prefix + mount)
      }
    }
  }
  walk(app._router.stack, '')
  return found.filter((r) => r.name.includes('/api'))
}

describe('route guards', () => {
  const PUBLIC = ['POST /api/auth/register', 'POST /api/auth/login']
  const routes = allRoutes()

  it('finds the API routes (so the checks below are really checking something)', () => {
    expect(routes.length).toBeGreaterThan(30)
    expect(routes.map((r) => r.name)).toEqual(expect.arrayContaining([...PUBLIC, 'GET /api/users/', 'GET /api/audit-events/']))
  })

  it('only sign-up and sign-in are open without a login', () => {
    const open = routes.filter((r) => r.handlers[0].name !== 'authenticate').map((r) => r.name)
    expect(open.sort()).toEqual([...PUBLIC].sort())
  })

  it('every other route also names the roles allowed, and self-registered members get none', () => {
    const problems = routes
      .filter((r) => !PUBLIC.includes(r.name))
      .filter((r) => {
        const roles = r.handlers.find((h) => Array.isArray(h.roles))?.roles
        return !roles || roles.length === 0 || roles.includes('member')
      })
      .map((r) => r.name)
    expect(problems).toEqual([])
  })
})

// ─── Tokens ───────────────────────────────────────────────────────────────────

describe('tokens', () => {
  beforeEach(() => jest.spyOn(userService, 'listUsers').mockResolvedValue([]))

  it('accepts a valid token', async () => {
    expect((await request(app).get('/api/users').set(bearer(tokenFor('admin')))).status).toBe(200)
  })

  it.each([
    ['signed with another secret', () => jwt.sign(claims(), 'someone-elses-secret')],
    ['expired', () => tokenFor('admin', 5, { expiresIn: -10 })],
    ['altered to claim admin', () => {
      const [head, , sig] = tokenFor('inspector').split('.')
      return [head, Buffer.from(JSON.stringify(claims('admin'))).toString('base64url'), sig].join('.')
    }],
    ['unsigned ("alg": "none")', () => {
      const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
      return `${part({ alg: 'none', typ: 'JWT' })}.${part(claims())}.`
    }],
  ])('refuses a token %s', async (_label, makeToken) => {
    const res = await request(app).get('/api/users').set(bearer(makeToken()))
    expect(res.status).toBe(401)
    expect(res.body.code).toBe('TOKEN_EXPIRED')
    expect(userService.listUsers).not.toHaveBeenCalled()
  })

  it('signs with HS256 for one 8-hour shift, and carries no password', () => {
    const token = tokenService.signToken({ id: 7, name: 'Ivy', email: 'ivy@ems.example', role: 'inspector', password: '$2a$12$hash' })
    const [head, body] = token.split('.').slice(0, 2).map((p) => JSON.parse(Buffer.from(p, 'base64url').toString()))
    expect(head.alg).toBe('HS256')
    expect(body.exp - body.iat).toBe(8 * 60 * 60)
    expect(Object.keys(body).sort()).toEqual(['contractorId', 'email', 'exp', 'iat', 'name', 'role', 'sub'])
  })

  describe('in production', () => {
    const saved = { ...process.env }
    afterEach(() => { process.env = { ...saved } })

    it('refuses to sign or check tokens without a long JWT_SECRET of its own', () => {
      process.env.NODE_ENV = 'production'
      delete process.env.JWT_SECRET
      expect(() => tokenService.jwtSecret()).toThrow(/JWT_SECRET must be set/)
      process.env.JWT_SECRET = 'short'
      expect(() => tokenService.jwtSecret()).toThrow(/at least 32 characters/)
      process.env.JWT_SECRET = 'x'.repeat(40)
      expect(tokenService.jwtSecret()).toBe('x'.repeat(40))
    })

    it('does not accept a token signed with the shared development secret', async () => {
      process.env.NODE_ENV = 'production'
      process.env.JWT_SECRET = 'p'.repeat(40)
      const res = await request(app).get('/api/users').set(bearer(tokenFor('admin')))
      expect(res.status).toBe(401)
    })
  })
})

// ─── Cutting off access straight away ─────────────────────────────────────────

describe('ending sessions when access changes', () => {
  const now = Math.floor(Date.now() / 1000)

  it('refuses a token issued before the account lost access, and accepts a newer one', async () => {
    jest.spyOn(userService, 'listUsers').mockResolvedValue([])
    const old = jwt.sign({ ...claims('admin', 5), iat: now - 60 }, process.env.DEV_JWT_SECRET)
    sessionService.revokeSessions(5, (now - 30) * 1000)

    const refused = await request(app).get('/api/users').set(bearer(old))
    expect(refused.status).toBe(401)
    expect(refused.body).toEqual({ success: false, code: 'SESSION_REVOKED', message: 'Your access has changed. Sign in again.' })

    const fresh = jwt.sign({ ...claims('admin', 5), iat: now }, process.env.DEV_JWT_SECRET)
    expect((await request(app).get('/api/users').set(bearer(fresh))).status).toBe(200)
    // Other people are not affected
    expect((await request(app).get('/api/users').set(bearer(tokenFor('admin', 6)))).status).toBe(200)
  })

  describe('userService.updateUser', () => {
    const ADMIN = { sub: 1, role: 'admin' }
    const account = (fields) => {
      const r = { id: 4, name: 'Darren Ong', email: 'darren@ems.example', role: 'inspector', contractorId: null, isActive: true, ...fields }
      r.update = jest.fn(async (values) => Object.assign(r, values))
      return r
    }
    const revoked = () => sessionService.isRevoked({ sub: 4, iat: Math.floor(Date.now() / 1000) })

    beforeEach(() => {
      jest.spyOn(sequelize, 'transaction').mockImplementation(async (fn) => fn('tx'))
      jest.spyOn(DefectEvent, 'create').mockResolvedValue({})
    })

    it('ends the sessions of a deactivated account', async () => {
      jest.spyOn(User, 'findByPk').mockResolvedValue(account())
      await userService.updateUser(4, { isActive: false }, ADMIN)
      expect(revoked()).toBe(true)
    })

    it('ends the sessions of an account whose role changes', async () => {
      jest.spyOn(User, 'findByPk').mockResolvedValue(account())
      await userService.updateUser(4, { role: 'admin' }, ADMIN)
      expect(revoked()).toBe(true)
    })

    it('leaves the person signed in when only their name changes', async () => {
      jest.spyOn(User, 'findByPk').mockResolvedValue(account())
      await userService.updateUser(4, { name: 'Darren O.' }, ADMIN)
      expect(revoked()).toBe(false)
    })

    it('leaves the person signed in when the save fails', async () => {
      const a = account()
      a.update.mockRejectedValue(new Error('connection lost'))
      jest.spyOn(User, 'findByPk').mockResolvedValue(a)
      await expect(userService.updateUser(4, { isActive: false }, ADMIN)).rejects.toThrow('connection lost')
      expect(revoked()).toBe(false)
    })
  })

  it('at start-up, refuses tokens issued before the restart to deactivated accounts', async () => {
    const findAll = jest.spyOn(User, 'findAll').mockResolvedValue([{ id: 7 }, { id: 9 }])
    expect(await sessionService.loadRevocations()).toBe(2)
    expect(findAll).toHaveBeenCalledWith({ where: { isActive: false }, attributes: ['id'], raw: true })
    expect(sessionService.isRevoked({ sub: 7, iat: Math.floor(Date.now() / 1000) - 3600 })).toBe(true)
    expect(sessionService.isRevoked({ sub: 8, iat: Math.floor(Date.now() / 1000) - 3600 })).toBe(false)
  })
})

// ─── What the API gives away ──────────────────────────────────────────────────

describe('responses', () => {
  it('never include a password hash, even when the database row has one', async () => {
    const row = { id: 4, name: 'Darren Ong', email: 'darren@ems.example', role: 'inspector', contractorId: null, isActive: true, password: '$2a$12$secrethash', lastLoginAt: null }
    jest.spyOn(User, 'findAll').mockResolvedValue([row])
    const res = await request(app).get('/api/users').set(bearer(tokenFor('admin')))
    expect(res.status).toBe(200)
    expect(res.text).not.toContain('secrethash')
    expect(res.body.data[0]).not.toHaveProperty('password')
  })

  it('carry security headers, and API answers are never cached', async () => {
    const health = await request(app).get('/health')
    expect(health.headers['x-content-type-options']).toBe('nosniff')
    expect(health.headers['x-frame-options']).toBe('DENY')
    expect(health.headers['referrer-policy']).toBe('no-referrer')
    expect(health.headers['x-powered-by']).toBeUndefined()
    expect(health.headers['cache-control']).toBeUndefined()

    const api = await request(app).get('/api/lifts')
    expect(api.headers['cache-control']).toBe('no-store')
  })

  it('tell browsers to stay on HTTPS in production', async () => {
    const env = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      expect((await request(app).get('/health')).headers['strict-transport-security']).toBe('max-age=15552000; includeSubDomains')
    } finally {
      process.env.NODE_ENV = env
    }
  })

  it('answer a broken JSON body with a plain 400, not the parser’s details', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email": ')
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ success: false, code: 'INVALID_JSON', message: 'The request body is not valid JSON.' })
  })

  it('hide database errors behind a plain 500', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    jest.spyOn(User, 'findOne').mockRejectedValue(new Error('relation "users" does not exist'))
    const res = await request(app).post('/api/auth/login').send({ email: 'a@ems.example', password: 'whatever1' })
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ success: false, code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' })
    expect(console.error).toHaveBeenCalled() // still logged for us
  })
})
