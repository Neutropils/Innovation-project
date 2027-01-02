// Owner: Kwan - audit log (F07.3). Read only: events are written by the services that make
// the changes, through auditService.logEvent(), never through the API.
const router = require('express').Router()
const { authenticate, authorise } = require('../middleware')
const controller = require('../controllers/auditController')

// Admin only: the log names people and shows account changes (F07.4 data protection)
router.get('/', authenticate, authorise('admin'), controller.listEvents)   // ?recordType=&from=&to=&q=&page=&pageSize=

module.exports = router
