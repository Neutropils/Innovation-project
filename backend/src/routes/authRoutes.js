const router = require('express').Router()
const { register, login } = require('../controllers/authController')
const { loginLimiter } = require('../middleware/loginLimiter')

// Public: these are how you get a token. Every other /api route needs one
// (checked for every route by the route-guard test in tests/kwan/dataProtection.test.js).
router.post('/register', register)
router.post('/login', loginLimiter, login) // F07.4: 5 wrong passwords -> wait 15 minutes

module.exports = router
