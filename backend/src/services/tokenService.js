// Owner: Kwan - F07.1 / F07.4: signing and checking login tokens, in one place, so the
// secret, algorithm and lifetime can't drift apart between login and authenticate.
const jwt = require('jsonwebtoken')

const ALGORITHM = 'HS256'
const LIFETIME = '8h' // one working shift
const MIN_PRODUCTION_SECRET = 32

// The signing secret. Production must set its own long JWT_SECRET: the shared
// DEV_JWT_SECRET is in .env.example for everyone, so a token signed with it proves nothing.
// Throws instead of signing with a missing or weak secret.
function jwtSecret() {
  if (process.env.NODE_ENV === 'production') {
    const secret = process.env.JWT_SECRET
    if (!secret || secret.length < MIN_PRODUCTION_SECRET) {
      throw new Error(`JWT_SECRET must be set to a random string of at least ${MIN_PRODUCTION_SECRET} characters in production.`)
    }
    return secret
  }
  if (!process.env.DEV_JWT_SECRET) throw new Error('DEV_JWT_SECRET is not set. Copy it from backend/.env.example.')
  return process.env.DEV_JWT_SECRET
}

// The claims are what routes need without another database read. No password, no secrets:
// a JWT is signed, not encrypted, so anyone holding it can read them.
function signToken(user) {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email, role: user.role, contractorId: user.contractorId ?? null },
    jwtSecret(),
    { algorithm: ALGORITHM, expiresIn: LIFETIME }
  )
}

// Returns the claims, or throws if the token is forged, altered or expired.
// The algorithm is pinned, so a token claiming another one (e.g. "none") is refused.
function verifyToken(token) {
  return jwt.verify(token, jwtSecret(), { algorithms: [ALGORITHM] })
}

module.exports = { jwtSecret, signToken, verifyToken, LIFETIME }
