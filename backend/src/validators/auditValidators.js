// Owner: Kwan - query string for GET /api/audit-events (F07.3)
const Yup = require('yup')
const { RECORD_TYPES } = require('../models/DefectEvent')

const isoDate = (label) => Yup.string().matches(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a date like 2027-01-31`)

const auditQuerySchema = Yup.object({
  recordType: Yup.string().oneOf(RECORD_TYPES, `Record type must be one of: ${RECORD_TYPES.join(', ')}`),
  from: isoDate('From'),
  to: isoDate('To').test('after-from', 'To must be on or after From', function check(to) {
    const { from } = this.parent
    return !from || !to || to >= from // YYYY-MM-DD strings sort like dates
  }),
  q: Yup.string().trim().max(100),
  page: Yup.number().integer().min(1).default(1),
  pageSize: Yup.number().integer().min(1).max(100).default(30),
})

module.exports = { auditQuerySchema }
