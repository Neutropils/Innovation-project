// Owner: Si Qi - Yup schemas for the defect endpoints.
// Use with { abortEarly: false, stripUnknown: true } (see defectController).
const Yup = require('yup')
const { DEFECT_STATUSES, SEVERITIES } = require('../models/Defect')

// ─── Query strings: an empty value (?status=) counts as "not set" ─────────────

const blankToUndefined = (value, original) => (original === '' ? undefined : value)

const idParam = (name) => Yup.number().transform(blankToUndefined)
  .typeError(`${name} must be a number`).integer(`${name} must be a whole number`).positive(`${name} must be positive`)

const choice = (name, values) => Yup.string().transform(blankToUndefined)
  .oneOf(values, `${name} must be one of: ${values.join(', ')}`)

// A real calendar date: 2026-02-31 is refused here instead of failing in the database
function isRealDate(value) {
  if (value === undefined) return true
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}
const dateParam = (name) => Yup.string().transform(blankToUndefined)
  .test('real-date', `${name} must be a date as YYYY-MM-DD`, isRealDate)

// GET /api/defects and /api/defects/export
const listQuerySchema = Yup.object({
  contractorId: idParam('contractorId'),
  liftId: idParam('liftId'),
  status: choice('status', ['active', ...DEFECT_STATUSES]),
  severity: choice('severity', SEVERITIES),
  overdue: Yup.boolean().transform(blankToUndefined).typeError('overdue must be true or false'),
  dueFrom: dateParam('dueFrom'),
  dueTo: dateParam('dueTo'),
  raisedFrom: dateParam('raisedFrom'),
  raisedTo: dateParam('raisedTo'),
  q: Yup.string().trim().max(200, 'Search must be 200 characters or fewer'),
})

// GET /api/overview
const overviewQuerySchema = Yup.object({ from: dateParam('from'), to: dateParam('to') })

// PATCH /api/defects/:id/assign
const assignSchema = Yup.object({
  contractorId: Yup.number()
    .typeError('contractorId must be a number')
    .integer('contractorId must be a whole number')
    .positive('contractorId must be positive')
    .required('Choose a contractor'),
  reason: Yup.string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters')
    .max(500, 'Reason must be 500 characters or fewer')
    .required('A reason is required'),
})

module.exports = { assignSchema, listQuerySchema, overviewQuerySchema }
