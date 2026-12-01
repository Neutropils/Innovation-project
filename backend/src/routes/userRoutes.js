// Owner: Kwan - user management (F04.3). Contractor accounts are linked to a company here.
const router = require('express').Router()
const { authenticate, authorise } = require('../middleware')
const controller = require('../controllers/userController')

router.get('/', authenticate, authorise('admin'), controller.listUsers)
router.post('/', authenticate, authorise('admin'), controller.createUser)                         // { name, email, role, contractorId? } -> includes temporaryPassword once
router.patch('/:id', authenticate, authorise('admin'), controller.updateUser)                     // change details, role, contractor, deactivate

module.exports = router
