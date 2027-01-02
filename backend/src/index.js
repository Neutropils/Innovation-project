const express = require('express')
const cors = require('cors')
require('dotenv').config()

const { testConnection } = require('./config')
require('./models')   // initialise all models and associations
const routes = require('./routes')
const { securityHeaders } = require('./middleware/securityHeaders')
const { jwtSecret } = require('./services/tokenService')
const { loadRevocations } = require('./services/sessionService')

const app = express()

// F07.4 data protection
app.disable('x-powered-by')   // don't advertise the framework and its version
app.use(securityHeaders)
// Hosted behind one proxy (Render): trust it, so req.ip is the client's address (login limiter)
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1)

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}))
app.use(express.json({ limit: '1mb' }))   // bulk lift import sends a CSV file's text (default 100kb is about 1,200 lifts)

// Health check - verify the server is reachable before wiring up features
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'Innovation API', env: process.env.NODE_ENV || 'development' })
})

// All feature routes mounted under /api
app.use('/api', routes)

// 404 fallback
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.method} ${req.path} not found` })
})

// Global error handler
// F07.4: the browser gets a plain message; the details (which can name tables, columns or
// file paths) only go to the server log.
const PLAIN_ERRORS = {
  'entity.parse.failed': [400, 'INVALID_JSON', 'The request body is not valid JSON.'],
  'entity.too.large': [413, 'TOO_LARGE', 'The request is too large.'],
}
app.use((err, req, res, next) => {   // eslint-disable-line no-unused-vars -- Express needs all four arguments
  const [status, code, message] = PLAIN_ERRORS[err.type] ?? [500, 'INTERNAL_ERROR', 'Something went wrong on our side.']
  if (status === 500) console.error(err)
  res.status(status).json({ success: false, code, message })
})

// Only start listening when run directly (npm start / npm run dev), not when imported by tests
if (require.main === module) {
  jwtSecret()   // F07.4: stop now, with a clear message, if production has no strong JWT_SECRET
  const PORT = process.env.PORT || 3000
  app.listen(PORT, async () => {
    console.log(`Innovation API running on port ${PORT}`)
    console.log(`Health check: http://localhost:${PORT}/health`)
    await testConnection().catch(() => {})   // error already logged by testConnection
    // F07.4: deactivated accounts can't use a token issued before this restart
    await loadRevocations().catch((err) => console.error('[sessions] Could not load deactivated accounts:', err.message))
  })
}

module.exports = app
