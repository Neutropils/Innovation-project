// Owner: Kwan - F07.4: HTTP headers that stop browsers and caches mishandling our data.
// The common ones from the helmet package, set by hand so no new dependency is needed.
function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff', // a CSV or JSON answer is never run as a script
    'X-Frame-Options': 'DENY', // the API can't be framed by another site (clickjacking)
    'Referrer-Policy': 'no-referrer', // URLs with ids and searches aren't sent to other sites
  })
  // Answers hold personal data (names, emails) and defect records: never keep a copy in the
  // browser cache or a shared proxy, e.g. on a shared tablet after signing out
  if (req.path.startsWith('/api')) res.set('Cache-Control', 'no-store')
  // Production is served over HTTPS only: tell browsers never to fall back to plain HTTP
  if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=15552000; includeSubDomains')
  next()
}

module.exports = { securityHeaders }
