const { verifyToken } = require('../services/tokenService')
const { isRevoked } = require('../services/sessionService')

// Verifies the JWT in the Authorization header.
// Attaches decoded payload to req.user on success.
// F07.4: a token from before the account was deactivated, or had its role or lift company
// changed, is refused too (see services/sessionService.js).
function authenticate(req, res, next) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Missing or invalid token.' })
  }
  let claims
  try {
    claims = verifyToken(header.slice(7))
  } catch {
    return res.status(401).json({ success: false, code: 'TOKEN_EXPIRED', message: 'Token is invalid or expired.' })
  }
  if (isRevoked(claims)) {
    return res.status(401).json({ success: false, code: 'SESSION_REVOKED', message: 'Your access has changed. Sign in again.' })
  }
  req.user = claims
  next()
}

// Restricts a route to specific role slugs.
// Usage: router.delete('/:id', authenticate, authorise('admin'), deleteProject)
function authorise(...roles) {
  const check = (req, res, next) => {
    if (!req.user) return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Not authenticated.' })
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'You do not have permission to perform this action.' })
    }
    next()
  }
  check.roles = roles // lets the route-guard test (tests/kwan/dataProtection.test.js) check every route's roles
  return check
}

module.exports = { authenticate, authorise }
