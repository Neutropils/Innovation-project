// Owner: Kwan - error handling shared by the lift, contractor and user controllers.
// Wraps a controller function so a Yup ValidationError becomes 422 VALIDATION_ERROR and an
// appError from a service becomes its own status and code (same shape as inspectionController).
const { error } = require('../utils')

function handleRequest(label, fn) {
  return async (req, res) => {
    try {
      return await fn(req, res)
    } catch (err) {
      if (err.name === 'ValidationError') return error(res, [...new Set(err.errors)].join(', '), 'VALIDATION_ERROR', 422)
      if (err.status) return error(res, err.message, err.code, err.status)
      console.error(`[${label}]`, err)
      return error(res, 'Something went wrong on our side.', 'INTERNAL_ERROR', 500)
    }
  }
}

// Positive whole-number id from the URL, or null
function parseId(req) {
  const id = Number(req.params.id)
  return Number.isInteger(id) && id > 0 ? id : null
}

module.exports = { handleRequest, parseId }
