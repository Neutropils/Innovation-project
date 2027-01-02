// Owner: Kwan - F07.4: cutting off a signed-in user straight away.
//
// A login token is valid for 8 hours and authenticate() only checks its signature, so
// without this a deactivated or demoted account would keep its old access until the token
// expired. When an admin deactivates an account, or changes its role or lift company,
// userService calls revokeSessions(): every token that account was given up to now is refused,
// and the person has to sign in again (which a deactivated account can't).
//
// Why a list in memory and not a database read on every request: it costs nothing per
// request, and routes and their tests keep working without a database. What it needs:
//   - after a restart the list is empty, so loadRevocations() refills it at start-up from the
//     accounts that are deactivated (index.js)
//   - it assumes one server process (true on our hosting); several would need a shared store
//     such as a users.tokens_valid_after column
const { User } = require('../models')

const revokedUpTo = new Map() // user id -> unix seconds; tokens issued at or before it are refused

function revokeSessions(userId, at = Date.now()) {
  revokedUpTo.set(Number(userId), Math.floor(at / 1000))
}

// `claims` is the verified token: sub = user id, iat = when it was issued (unix seconds).
// "At or before" errs on the safe side: a token from the same second as the change is refused.
function isRevoked(claims) {
  const cutoff = revokedUpTo.get(Number(claims.sub))
  return cutoff !== undefined && (claims.iat ?? 0) <= cutoff
}

// At start-up: tokens issued before the restart to accounts that are now deactivated
async function loadRevocations() {
  const inactive = await User.findAll({ where: { isActive: false }, attributes: ['id'], raw: true })
  const now = Date.now()
  inactive.forEach((u) => revokeSessions(u.id, now))
  return inactive.length
}

// For tests
function clearRevocations() {
  revokedUpTo.clear()
}

module.exports = { revokeSessions, isRevoked, loadRevocations, clearRevocations }
