// Owner: Si Qi - defect list, detail, reassignment, history, export, overview (F02, F05.4, F05.6, F08)
// Contractor actions on a defect (acknowledge, sign off, verify) live in Jerald's
// rectificationRoutes.js, which is mounted on the same /defects prefix.
const router = require('express').Router()
const { authenticate, authorise } = require('../middleware')
const controller = require('../controllers/defectController')

// /api/defects
router.get('/', authenticate, authorise('inspector', 'admin'), controller.listDefects)  // ?contractorId=&liftId=&status=&severity=&overdue=&dueFrom=&dueTo=&raisedFrom=&raisedTo=&q=
router.get('/export', authenticate, authorise('inspector', 'admin'), controller.exportDefects)  // CSV, same filters
router.get('/:id', authenticate, authorise('inspector', 'admin', 'contractor'), controller.getDefect)  // contractor: own company only
router.get('/:id/history', authenticate, authorise('inspector', 'admin', 'contractor'), controller.getHistory)  // F02.10 defect_events
router.patch('/:id/assign', authenticate, authorise('admin'), controller.assign)  // F02.4 { contractorId, reason }

// /api/overview
const overviewRouter = require('express').Router()
overviewRouter.get('/', authenticate, authorise('admin'), controller.getOverview)  // ?from=&to= counts

module.exports = router
module.exports.overviewRouter = overviewRouter
