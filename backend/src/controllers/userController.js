// Owner: Kwan - request/response handling for user management (F04.3). Business logic is in
// services/userService.js; this file only validates input and shapes the response.
const userService = require('../services/userService')
const { createUserSchema, updateUserSchema } = require('../validators/registerValidators')
const { success, created, notFound } = require('../utils')
const { handleRequest, parseId } = require('./handleRequest')

const YUP_OPTIONS = { abortEarly: false, stripUnknown: true }
const handle = (fn) => handleRequest('users', fn)

const listUsers = handle(async (req, res) => success(res, await userService.listUsers()))

// The response includes `temporaryPassword` once, for the admin to pass on privately
const createUser = handle(async (req, res) => {
  const values = await createUserSchema.validate(req.body, YUP_OPTIONS)
  return created(res, await userService.createUser(values, req.user))
})

const updateUser = handle(async (req, res) => {
  const id = parseId(req)
  if (!id) return notFound(res, 'That account no longer exists.')
  const changes = await updateUserSchema.validate(req.body, YUP_OPTIONS)
  return success(res, await userService.updateUser(id, changes, req.user))
})

module.exports = { listUsers, createUser, updateUser }
