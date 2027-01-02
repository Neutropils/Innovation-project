// Owner: Kwan - request/response handling for the lift register and bulk import. Business
// logic is in services/liftService.js; this file only validates input and shapes the response.
const liftService = require('../services/liftService')
const { createLiftSchema, updateLiftSchema, liftQuerySchema, importLiftsSchema } = require('../validators/registerValidators')
const { success, created, notFound } = require('../utils')
const { handleRequest, parseId } = require('./handleRequest')

const YUP_OPTIONS = { abortEarly: false, stripUnknown: true }
const handle = (fn) => handleRequest('lifts', fn)
const missing = (res) => notFound(res, 'That lift is not in the register.')

const listLifts = handle(async (req, res) => {
  const query = await liftQuerySchema.validate(req.query, YUP_OPTIONS)
  return success(res, await liftService.listLifts(query))
})

const getLift = handle(async (req, res) => {
  const id = parseId(req)
  if (!id) return missing(res)
  return success(res, await liftService.getLift(id))
})

const createLift = handle(async (req, res) => {
  const values = await createLiftSchema.validate(req.body, YUP_OPTIONS)
  return created(res, await liftService.createLift(values, req.user))
})

const updateLift = handle(async (req, res) => {
  const id = parseId(req)
  if (!id) return missing(res)
  const changes = await updateLiftSchema.validate(req.body, YUP_OPTIONS)
  return success(res, await liftService.updateLift(id, changes, req.user))
})

const exportLifts = handle(async (req, res) => {
  const csv = await liftService.exportCsv()
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  res.set('Content-Type', 'text/csv; charset=utf-8')
  res.set('Content-Disposition', `attachment; filename="lifts-${today}.csv"`)
  return res.status(200).send(csv)
})

const importLifts = handle(async (req, res) => {
  const { csv, dryRun, filename } = await importLiftsSchema.validate(req.body, YUP_OPTIONS)
  return success(res, await liftService.importLifts({ csv, dryRun, filename }, req.user))
})

module.exports = { listLifts, getLift, createLift, updateLift, exportLifts, importLifts }
