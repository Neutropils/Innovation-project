// Owner: Kwan - request/response handling for the contractor register. Business logic is in
// services/contractorService.js; this file only validates input and shapes the response.
const contractorService = require('../services/contractorService')
const { createContractorSchema, updateContractorSchema } = require('../validators/registerValidators')
const { success, created, notFound } = require('../utils')
const { handleRequest, parseId } = require('./handleRequest')

const YUP_OPTIONS = { abortEarly: false, stripUnknown: true }
const handle = (fn) => handleRequest('contractors', fn)
const missing = (res) => notFound(res, 'That contractor is not in the register.')

const listContractors = handle(async (req, res) => success(res, await contractorService.listContractors()))

const getContractor = handle(async (req, res) => {
  const id = parseId(req)
  if (!id) return missing(res)
  return success(res, await contractorService.getContractor(id))
})

const createContractor = handle(async (req, res) => {
  const values = await createContractorSchema.validate(req.body, YUP_OPTIONS)
  return created(res, await contractorService.createContractor(values, req.user))
})

const updateContractor = handle(async (req, res) => {
  const id = parseId(req)
  if (!id) return missing(res)
  const changes = await updateContractorSchema.validate(req.body, YUP_OPTIONS)
  return success(res, await contractorService.updateContractor(id, changes, req.user))
})

module.exports = { listContractors, getContractor, createContractor, updateContractor }
