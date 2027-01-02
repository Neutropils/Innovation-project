// Owner: Kwan - the lift register (F01.1, F01.2, F04.1, F04.5) and bulk lift import
// (F05.1, F05.2, F05.5). No req/res here; controllers/liftController.js calls these.
//
// Each lift comes back with what the Lifts page needs to decide what to check next:
// its last spot-check date and its open, overdue and to-verify defect counts. Those are read
// from Kandha's inspections and Si Qi's defects (read only - never written from here), with
// "overdue" decided by defectService.isOverdue() so every page agrees.
const { Op, fn, col, UniqueConstraintError } = require('sequelize')
const sequelize = require('../config')
const { Lift, Contractor, Inspection, Defect } = require('../models')
const { isOverdue } = require('./defectService')
const { checkImport } = require('./liftImport')
const { logEvent, describeUpdate } = require('./auditService')
const { appError } = require('../utils')

// Fields named in an audit note when a lift is updated (F07.3)
const AUDIT_FIELDS = {
  liftCode: 'Lift code', block: 'Block', label: 'Lift', street: 'Street', town: 'Town', postalCode: 'Postal code', contractorId: 'Contractor',
}
// How many lift codes an import's audit note lists before "and N more"
const IMPORT_NOTE_CODES = 20

// EMS works in Singapore, so "the day of the last check" is a Singapore date whatever
// time zone the server runs in. en-CA formats dates as YYYY-MM-DD.
const SG_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' })
const sgDate = (value) => (value ? SG_DATE.format(new Date(value)) : null)

const liftName = (lift) => `Blk ${lift.block}${lift.label ? ` ${lift.label}` : ''}`
const CONTRACTOR_INCLUDE = { model: Contractor, as: 'contractor', attributes: ['id', 'name', 'isActive'] }

function toApi(lift, { lastInspectedAt = null, defects = [] } = {}) {
  return {
    id: lift.id,
    liftCode: lift.liftCode,
    block: lift.block,
    label: lift.label ?? null,
    street: lift.street,
    town: lift.town ?? null,
    postalCode: lift.postalCode ?? null,
    contractorId: lift.contractorId,
    isActive: lift.isActive,
    liftName: liftName(lift),
    contractorName: lift.contractor?.name ?? null,
    lastInspectedAt,
    openDefects: defects.length,
    overdueDefects: defects.filter((d) => isOverdue(d)).length,
    pendingVerification: defects.filter((d) => d.status === 'pending_verification').length,
  }
}

// Last submitted spot-check (Singapore date) and unclosed defects for the given lifts.
async function loadActivity(liftIds) {
  if (liftIds.length === 0) return { lastChecks: new Map(), defectsByLift: new Map() }
  const [checks, defects] = await Promise.all([
    Inspection.findAll({
      where: { liftId: liftIds, status: 'submitted' },
      attributes: [[col('lift_id'), 'liftId'], [fn('MAX', col('submitted_at')), 'lastSubmittedAt']],
      group: [col('lift_id')],
      raw: true,
    }),
    Defect.findAll({
      where: { liftId: liftIds, status: { [Op.ne]: 'closed' } },
      attributes: ['liftId', 'status', 'dueDate'],
      raw: true,
    }),
  ])
  const lastChecks = new Map(checks.map((c) => [c.liftId, sgDate(c.lastSubmittedAt)]))
  const defectsByLift = new Map()
  for (const d of defects) {
    if (!defectsByLift.has(d.liftId)) defectsByLift.set(d.liftId, [])
    defectsByLift.get(d.liftId).push(d)
  }
  return { lastChecks, defectsByLift }
}

async function withActivity(lifts) {
  const { lastChecks, defectsByLift } = await loadActivity(lifts.map((l) => l.id))
  return lifts.map((lift) => toApi(lift, {
    lastInspectedAt: lastChecks.get(lift.id) ?? null,
    defects: defectsByLift.get(lift.id) ?? [],
  }))
}

// ─── Reading ──────────────────────────────────────────────────────────────────

// Every lift, active or not (the Lifts page hides inactive ones; Admin shows them marked).
// `q` narrows by lift code, block, street, town or postal code.
async function listLifts({ q } = {}) {
  const where = {}
  if (q) {
    const like = { [Op.iLike]: `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` }
    where[Op.or] = ['liftCode', 'block', 'label', 'street', 'town', 'postalCode'].map((field) => ({ [field]: like }))
  }
  const lifts = await Lift.findAll({ where, include: [CONTRACTOR_INCLUDE], order: [['liftCode', 'ASC']] })
  return withActivity(lifts)
}

async function getLift(id) {
  const lift = await Lift.findByPk(id, { include: [CONTRACTOR_INCLUDE] })
  if (!lift) throw appError(404, 'NOT_FOUND', 'That lift is not in the register.')
  const [result] = await withActivity([lift])
  return result
}

// ─── Saving ───────────────────────────────────────────────────────────────────

// A lift's contractor must be in the register. A new or moved lift needs an active one;
// a lift may keep an inactive contractor it already has.
async function assertContractor(contractorId, currentContractorId, transaction) {
  const contractor = await Contractor.findByPk(contractorId, { attributes: ['id', 'isActive'], transaction })
  if (!contractor) throw appError(422, 'VALIDATION_ERROR', 'Choose a contractor from the register.')
  if (!contractor.isActive && contractor.id !== currentContractorId) {
    throw appError(422, 'VALIDATION_ERROR', 'That contractor is inactive. Choose an active one.')
  }
}

async function assertCodeFree(liftCode, exceptId, transaction) {
  const clash = await Lift.findOne({ where: { liftCode }, attributes: ['id'], transaction })
  if (clash && clash.id !== exceptId) throw appError(409, 'DUPLICATE_LIFT_CODE', `${liftCode} is already in the register.`)
}

// Two admins saving the same code at once both pass the check above; the unique index stops
// the second, and this turns its error into the same message.
function rethrowDuplicate(err, liftCode) {
  if (err instanceof UniqueConstraintError) throw appError(409, 'DUPLICATE_LIFT_CODE', `${liftCode} is already in the register.`)
  throw err
}

// `actor` is req.user ({ sub, ... }) - who is recorded in the audit log.
// The lift and its audit entry are saved in one transaction: both or neither.
async function createLift(values, actor) {
  await assertCodeFree(values.liftCode)
  await assertContractor(values.contractorId)
  const lift = await sequelize.transaction(async (transaction) => {
    const saved = await Lift.create(values, { transaction }).catch((err) => rethrowDuplicate(err, values.liftCode))
    await logEvent({ actorId: actor?.sub, action: 'created', recordType: 'lift', recordId: saved.id, recordLabel: saved.liftCode }, { transaction })
    return saved
  })
  return getLift(lift.id)
}

// contractor id -> name, for an audit note that says "Apex Lifts → Summit Elevators" and not "1 → 2"
async function contractorNames(ids, transaction) {
  const rows = await Contractor.findAll({ where: { id: ids }, attributes: ['id', 'name'], raw: true, transaction })
  return new Map(rows.map((c) => [c.id, c.name]))
}

async function updateLift(id, changes, actor) {
  const lift = await Lift.findByPk(id)
  if (!lift) throw appError(404, 'NOT_FOUND', 'That lift is not in the register.')
  if (changes.liftCode !== undefined && changes.liftCode !== lift.liftCode) await assertCodeFree(changes.liftCode, lift.id)
  if (changes.contractorId !== undefined) await assertContractor(changes.contractorId, lift.contractorId)

  const before = lift.get({ plain: true }) // update() changes `lift` in place, so copy it first
  await sequelize.transaction(async (transaction) => {
    await lift.update(changes, { transaction }).catch((err) => rethrowDuplicate(err, changes.liftCode ?? lift.liftCode))

    const movedCompany = changes.contractorId !== undefined && changes.contractorId !== before.contractorId
    const names = movedCompany ? await contractorNames([before.contractorId, changes.contractorId], transaction) : new Map()
    const event = describeUpdate(before, changes, AUDIT_FIELDS, (field, value) => (field === 'contractorId' ? names.get(value) ?? value : value))
    if (event) {
      await logEvent({ actorId: actor?.sub, ...event, recordType: 'lift', recordId: lift.id, recordLabel: lift.liftCode }, { transaction })
    }
  })
  return getLift(lift.id)
}

// ─── Export (F05.3 for the register) ──────────────────────────────────────────

const EXPORT_COLUMNS = ['lift_code', 'block', 'lift', 'street', 'town', 'postal_code', 'contractor', 'active', 'last_checked']

// Quotes a cell when it has a comma, quote or line break. A cell that starts with = + - @ is
// prefixed with an apostrophe so a spreadsheet never runs typed text as a formula.
function csvCell(value) {
  if (value === null || value === undefined) return ''
  let text = String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// The whole register as CSV, in the same columns the import takes (plus active and last check),
// so an exported file can be edited and imported elsewhere.
async function exportCsv() {
  const lifts = await listLifts()
  const lines = lifts.map((l) =>
    [l.liftCode, l.block, l.label, l.street, l.town, l.postalCode, l.contractorName, l.isActive ? 'yes' : 'no', l.lastInspectedAt]
      .map(csvCell).join(','))
  return [EXPORT_COLUMNS.join(','), ...lines].join('\n')
}

// ─── Bulk import (F05.1, F05.2, F05.5) ────────────────────────────────────────

// dryRun (the default) only checks the file. With dryRun false the rows that passed are saved
// in one transaction - all of them or none - and the rejected rows are reported, not saved.
// A saved import is one audit entry naming the file and the lifts it added (a check is not logged).
async function importLifts({ csv, dryRun = true, filename }, actor) {
  return sequelize.transaction(async (transaction) => {
    const [existing, contractors] = await Promise.all([
      Lift.findAll({ attributes: ['liftCode'], raw: true, transaction }),
      Contractor.findAll({ attributes: ['id', 'name', 'isActive'], raw: true, transaction }),
    ])
    const result = checkImport(csv, { liftCodes: new Set(existing.map((l) => l.liftCode)), contractors })
    if (result.error) throw appError(422, result.error.code, result.error.message)

    if (!dryRun && result.ready.length > 0) {
      const rows = result.ready.map(({ row, contractorName, ...fields }) => ({ ...fields, isActive: true }))
      await Lift.bulkCreate(rows, { transaction }).catch((err) => {
        if (err instanceof UniqueConstraintError) {
          throw appError(409, 'DUPLICATE_LIFT_CODE', 'Some of these lifts were added while you were importing. Check the file again.')
        }
        throw err
      })

      const codes = result.ready.map((r) => r.liftCode)
      const listed = codes.slice(0, IMPORT_NOTE_CODES).join(', ')
      const more = codes.length > IMPORT_NOTE_CODES ? ` and ${codes.length - IMPORT_NOTE_CODES} more` : ''
      const skipped = result.rejected.length > 0 ? ` ${result.rejected.length} row${result.rejected.length === 1 ? '' : 's'} skipped.` : ''
      await logEvent({
        actorId: actor?.sub,
        action: 'imported',
        recordType: 'import',
        recordLabel: filename || 'CSV file',
        note: `Added ${codes.length} lift${codes.length === 1 ? '' : 's'}: ${listed}${more}.${skipped}`,
      }, { transaction })
    }
    return {
      dryRun,
      total: result.total,
      accepted: result.ready.length,
      ready: result.ready,
      fixes: result.fixes,
      rejected: result.rejected,
    }
  })
}

module.exports = { listLifts, getLift, createLift, updateLift, exportCsv, importLifts, toApi, sgDate }
