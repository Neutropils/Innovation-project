// Owner: Kwan - request/response handling for the audit log (F07.3). The query is in
// services/auditService.js; this file only validates the filters and shapes the response.
const auditService = require('../services/auditService')
const { auditQuerySchema } = require('../validators/auditValidators')
const { success } = require('../utils')
const { handleRequest } = require('./handleRequest')

const YUP_OPTIONS = { abortEarly: false, stripUnknown: true }

// GET /api/audit-events?recordType=&from=&to=&q=&page=&pageSize=
// -> { items, total, page, pageSize }, newest first
const listEvents = handleRequest('audit', async (req, res) => {
  const filters = await auditQuerySchema.validate(req.query, YUP_OPTIONS)
  return success(res, await auditService.listEvents(filters))
})

module.exports = { listEvents }
