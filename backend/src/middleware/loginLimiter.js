// Owner: Kwan - F07.1 / F07.4: slows down password guessing on POST /api/auth/login.
//
// After MAX_FAILURES wrong passwords for the same email from the same address within
// WINDOW_MS, further attempts get 429 until the window ends. A successful sign-in clears
// the count.
//
// Keyed by address + email, not email alone, so someone typing a colleague's email wrong on
// purpose can't lock that colleague out from their own device.
// Kept in memory (one server process); a restart clears it, which only makes it more lenient.
const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5
const MAX_TRACKED = 10000 // old entries are swept once the map gets this big

const failures = new Map() // key -> { count, firstAt }

const keyFor = (req) => `${req.ip}|${String(req.body?.email ?? '').trim().toLowerCase()}`

function sweep(now) {
  for (const [key, entry] of failures) {
    if (now - entry.firstAt > WINDOW_MS) failures.delete(key)
  }
}

function loginLimiter(req, res, next) {
  const key = keyFor(req)
  const now = Date.now()
  const entry = failures.get(key)
  if (entry && now - entry.firstAt > WINDOW_MS) failures.delete(key)
  else if (entry && entry.count >= MAX_FAILURES) {
    const seconds = Math.ceil((entry.firstAt + WINDOW_MS - now) / 1000)
    const minutes = Math.ceil(seconds / 60)
    res.set('Retry-After', String(seconds))
    return res.status(429).json({
      success: false,
      code: 'TOO_MANY_ATTEMPTS',
      message: `Too many failed sign-ins. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    })
  }

  // Count the outcome once the login controller has answered, so the controller is unchanged
  res.on('finish', () => {
    if (res.statusCode === 401) {
      const current = failures.get(key)
      if (current) current.count += 1
      else failures.set(key, { count: 1, firstAt: Date.now() })
      if (failures.size > MAX_TRACKED) sweep(Date.now())
    } else if (res.statusCode === 200) {
      failures.delete(key)
    }
  })
  next()
}

// For tests
function resetLoginLimiter() {
  failures.clear()
}

module.exports = { loginLimiter, resetLoginLimiter, MAX_FAILURES, WINDOW_MS }
