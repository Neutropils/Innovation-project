// Owner: Kwan - contractor register (F04.2, F04.4)
const router = require('express').Router()
const { authenticate, authorise } = require('../middleware')
const controller = require('../controllers/contractorController')

router.get('/', authenticate, authorise('inspector', 'admin'), controller.listContractors)
router.get('/:id', authenticate, authorise('inspector', 'admin'), controller.getContractor)       // contractor + its lifts
router.post('/', authenticate, authorise('admin'), controller.createContractor)
router.patch('/:id', authenticate, authorise('admin'), controller.updateContractor)              // isActive false refused while it has active lifts

module.exports = router
