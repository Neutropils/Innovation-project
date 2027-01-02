// Owner: Kwan - error handling shared by the lift, contractor, user and audit controllers.
// Wraps a controller function so a Yup ValidationError becomes 422 VALIDATION_ERROR and an
// appError from a service becomes its own status and code (same shape as inspectionController).
//
// F07.5: when the database itself refuses a change (a rule the services missed, or two
// requests at the same moment), the answer says what kind of problem it is instead of a 500.
const { UniqueConstraintError, ForeignKeyConstraintError, DatabaseError } = require('sequelize')
const { error } = require('../utils')

const CHECK_VIOLATION = '23514' // Postgres error code for a failed CHECK constraint

function databaseRefusal(err) {
  if (err instanceof UniqueConstraintError) {
    return [409, 'DUPLICATE', 'That is already in the register. Reload the page to see it.']
  }
  if (err instanceof ForeignKeyConstraintError) {
    return [409, 'LINKED_RECORD', 'This refers to a record that no longer exists, or is still in use elsewhere. Reload the page and try again.']
  }
  if (err instanceof DatabaseError && err.parent?.code === CHECK_VIOLATION) {
    return [422, 'INTEGRITY_RULE', 'This change would leave records that don’t fit together, so it was not saved.']
  }
  return null
}

function handleRequest(label, fn) {
  return async (req, res) => {
    try {
      return await fn(req, res)
    } catch (err) {
      if (err.name === 'ValidationError') return error(res, [...new Set(err.errors)].join(', '), 'VALIDATION_ERROR', 422)
      if (err.status) return error(res, err.message, err.code, err.status)
      const refusal = databaseRefusal(err)
      if (refusal) {
        console.warn(`[${label}] database refused a change:`, err.message) // worth a look: a service check missed it
        return error(res, refusal[2], refusal[1], refusal[0])
      }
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
