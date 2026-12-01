// Owner: Kwan - lift register, search, export and bulk import (F01.1, F01.2, F04.1, F04.5, F05.1, F05.2, F05.5)
const router = require('express').Router()
const { authenticate, authorise } = require('../middleware')
const controller = require('../controllers/liftController')

router.get('/', authenticate, authorise('inspector', 'admin'), controller.listLifts)              // ?q= search by code, block, street, town, postal code
router.get('/export', authenticate, authorise('admin'), controller.exportLifts)                   // CSV of the whole register
router.post('/import', authenticate, authorise('admin'), controller.importLifts)                  // { csv, dryRun } -> { total, accepted, ready, fixes, rejected }
router.get('/:id', authenticate, authorise('inspector', 'admin'), controller.getLift)             // lift + its contractor and activity
router.post('/', authenticate, authorise('admin'), controller.createLift)
router.patch('/:id', authenticate, authorise('admin'), controller.updateLift)                     // any fields; isActive false to deactivate

module.exports = router
