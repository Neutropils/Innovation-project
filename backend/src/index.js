const express = require('express')
const cors = require('cors')
require('dotenv').config()

const { testConnection } = require('./config')
require('./models')   // initialise all models and associations
const routes = require('./routes')

const app = express()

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
app.use((err, req, res, next) => {
  console.error(err)
  res.status(err.status || 500).json({ success: false, message: err.message || 'Internal server error' })
})

// Only start listening when run directly (npm start / npm run dev), not when imported by tests
if (require.main === module) {
  const PORT = process.env.PORT || 3000
  app.listen(PORT, async () => {
    console.log(`Innovation API running on port ${PORT}`)
    console.log(`Health check: http://localhost:${PORT}/health`)
    await testConnection().catch(() => {})   // error already logged by testConnection
  })
}

module.exports = app
