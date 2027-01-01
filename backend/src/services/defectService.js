// Owner: Si Qi - defect creation, status rules, due dates (F02)
//
// CONTRACT (agreed in the skeleton PR - don't change signatures without telling the team):
//
//   createFromInspection(inspectionId, { transaction })
//     Called by Kandha's submit. Creates one 'open' defect per 'defect' answer, assigned to
//     the lift's contractor, with a due date from its severity. Safe to call twice: an answer
//     that already has a defect is skipped. Returns the created defects.
//
//   transition(defectId, toStatus, user, { note, reason, transaction })
//     The ONLY way to change defects.status. `user` is req.user ({ sub, role, contractorId }).
//     Throws appError 404 / 409 INVALID_TRANSITION / 403 FORBIDDEN / 422 VALIDATION_ERROR.
//     Writes a defect_events row. Returns the updated defect.
//     It does NOT check sign-off evidence - Jerald's signoffService does that before calling it.
//
//   isOverdue(defect, today)  -  true when past due and not closed. A flag, not a status.
//
//   listDefects(filters)                  -  filtered list, soonest due first (F02.3, F02.8, F02.9)
//   exportCsv(filters)                    -  the same list as a CSV report (F05.4, F05.6)
//   getDefect(defectId, user)             -  one defect for the detail page (F02.2)
//   getHistory(defectId, user)            -  its defect_events, oldest first (F02.10)
//   reassign(defectId, { contractorId, reason }, user)  -  admin moves it to another company (F02.4)
//   A contractor only sees their own company's defects; anyone else's answer 404.
//
// Built in the skeleton so everyone can code against real behaviour from day 1.
// Overview counts are in overviewService.js. Still to do: confirm the due-date rules with EMS.
const { Op } = require('sequelize')
const {
  Defect, DefectEvent, Inspection, InspectionResult, ChecklistItem, Lift, Contractor, User,
} = require('../models')
const sequelize = require('../config')
const { logEvent } = require('./auditService')
const { appError } = require('../utils')
const { sgDate, addDays, startOfSgDay } = require('../utils/sgDate')

// Days until due, by severity. PLACEHOLDERS - confirm with EMS (open question in
// design/feature-dependencies.md). Changing them here changes them everywhere.
const SEVERITY_DUE_DAYS = { critical: 1, major: 7, minor: 14 }

// Every allowed status move - mirrors the table in design/workflow-diagram.md.
const TRANSITIONS = [
  { from: 'open',                 to: 'acknowledged',         roles: ['contractor'] },
  { from: 'acknowledged',         to: 'in_progress',          roles: ['contractor'] },
  { from: 'in_progress',          to: 'pending_verification', roles: ['contractor'] },
  { from: 'pending_verification', to: 'closed',               roles: ['inspector', 'admin'] },
  { from: 'pending_verification', to: 'in_progress',          roles: ['inspector', 'admin'], requiresReason: true },
]

function findTransition(from, to) {
  return TRANSITIONS.find((t) => t.from === from && t.to === to) || null
}

// 'YYYY-MM-DD' that is SEVERITY_DUE_DAYS[severity] days after `from` (Singapore calendar days).
function dueDateFor(severity, from = new Date()) {
  const days = SEVERITY_DUE_DAYS[severity]
  if (days === undefined) throw appError(422, 'VALIDATION_ERROR', `Unknown severity: ${severity}`)
  return addDays(sgDate(from), days)
}

function isOverdue(defect, today = new Date()) {
  if (!defect || defect.status === 'closed') return false
  return defect.dueDate < sgDate(today)
}

async function createFromInspection(inspectionId, { transaction } = {}) {
  const inspection = await Inspection.findByPk(inspectionId, {
    include: [
      { model: Lift, as: 'lift' },
      { model: InspectionResult, as: 'results', where: { result: 'defect' }, required: false },
    ],
    transaction,
  })
  if (!inspection) throw appError(404, 'NOT_FOUND', `Inspection ${inspectionId} not found`)

  const createdDefects = []
  for (const result of inspection.results) {
    if (!result.severity) {
      throw appError(422, 'VALIDATION_ERROR', `Checklist answer ${result.id} is a defect but has no severity`)
    }
    const existing = await Defect.findOne({ where: { inspectionResultId: result.id }, transaction })
    if (existing) continue

    const defect = await Defect.create({
      inspectionId: inspection.id,
      inspectionResultId: result.id,
      liftId: inspection.liftId,
      contractorId: inspection.lift.contractorId,
      description: result.defectDescription || 'Defect found during spot-check',
      location: result.defectLocation,
      severity: result.severity,
      status: 'open',
      dueDate: dueDateFor(result.severity),
    }, { transaction })

    await logEvent({
      defectId: defect.id,
      actorId: inspection.inspectorId,
      action: 'created',
      toStatus: 'open',
    }, { transaction })
    createdDefects.push(defect)
  }
  return createdDefects
}

async function transition(defectId, toStatus, user, { note = null, reason = null, transaction } = {}) {
  const defect = await Defect.findByPk(defectId, { transaction })
  if (!defect) throw appError(404, 'NOT_FOUND', `Defect ${defectId} not found`)

  const fromStatus = defect.status
  const rule = findTransition(fromStatus, toStatus)
  if (!rule) {
    throw appError(409, 'INVALID_TRANSITION', `A defect cannot move from ${fromStatus} to ${toStatus}`)
  }
  if (!rule.roles.includes(user.role)) {
    throw appError(403, 'FORBIDDEN', `A ${user.role} cannot move a defect from ${fromStatus} to ${toStatus}`)
  }
  if (user.role === 'contractor' && user.contractorId !== defect.contractorId) {
    throw appError(403, 'FORBIDDEN', 'This defect is assigned to another contractor')
  }
  if (rule.requiresReason && !(reason && reason.trim())) {
    throw appError(422, 'VALIDATION_ERROR', 'A reason is required to reject a repair')
  }

  // Only update if the status is still what we read, so two people acting at once
  // can't both succeed (e.g. approve and reject the same repair).
  const changes = { status: toStatus, closedAt: toStatus === 'closed' ? new Date() : null }
  const [count] = await Defect.update(changes, { where: { id: defect.id, status: fromStatus }, transaction })
  if (count === 0) {
    throw appError(409, 'INVALID_TRANSITION', 'This defect was changed by someone else - reload and try again')
  }

  await logEvent({
    defectId: defect.id,
    actorId: user.sub,
    action: 'status_change',
    fromStatus,
    toStatus,
    note: reason || note,
  }, { transaction })

  return defect.reload({ transaction })
}

// ─── Reading one defect and its history ───────────────────────────────────────

const displayId = (id) => `DEF-${String(id).padStart(6, '0')}`
const inspectionDisplayId = (id) => `INS-${String(id).padStart(6, '0')}`

// A contractor may only see defects assigned to their own company. Answer 404 rather
// than 403 so another company's defect numbers are not confirmed to exist.
function assertCanSee(defect, user) {
  if (!defect || (user.role === 'contractor' && user.contractorId !== defect.contractorId)) {
    throw appError(404, 'NOT_FOUND', 'Defect not found')
  }
}

// Everything toDefectDto() needs, loaded in one query
const DEFECT_INCLUDE = [
  { model: Lift, as: 'lift', attributes: ['id', 'liftCode', 'block', 'label', 'street'] },
  { model: Contractor, as: 'contractor', attributes: ['id', 'name'] },
  {
    model: InspectionResult, as: 'result', attributes: ['id'],
    include: [{ model: ChecklistItem, as: 'item', attributes: ['id', 'code', 'section', 'description'] }],
  },
  {
    model: Inspection, as: 'inspection', attributes: ['id'],
    include: [{ model: User, as: 'inspector', attributes: ['id', 'name'] }],
  },
]

// The one defect shape every endpoint returns (design/siqi/api-documentation.md).
// `item` is what the inspector typed; `checklistItem` is the official form's item that failed.
function toDefectDto(d) {
  const lift = d.lift || {}
  const checklist = d.result?.item
  const inspector = d.inspection?.inspector
  return {
    id: d.id,
    code: displayId(d.id),
    inspectionId: d.inspectionId,
    inspectionCode: d.inspectionId ? inspectionDisplayId(d.inspectionId) : null,
    checklistItem: checklist
      ? { code: checklist.code, section: checklist.section, text: checklist.description }
      : null,
    raisedBy: inspector ? { id: inspector.id, name: inspector.name } : null,
    liftId: d.liftId,
    liftCode: lift.liftCode ?? null,
    liftName: lift.block ? `Blk ${lift.block} ${lift.label || lift.street}` : null,
    item: d.description,
    description: d.description,
    location: d.location,
    severity: d.severity,
    status: d.status,
    contractorId: d.contractorId,
    contractorName: d.contractor?.name ?? null,
    dueDate: d.dueDate,
    overdue: isOverdue(d),
    createdAt: d.createdAt,
    closedAt: d.closedAt,
  }
}

async function getDefect(defectId, user) {
  const defect = await Defect.findByPk(defectId, { include: DEFECT_INCLUDE })
  assertCanSee(defect, user)
  return toDefectDto(defect)
}

// ─── List and report (F02.3, F02.8, F02.9, F05.4, F05.6) ──────────────────────

// Inclusive Singapore days -> a condition for a timestamp column; null when neither is set
function dayRange(from, to) {
  if (!from && !to) return null
  return {
    ...(from && { [Op.gte]: startOfSgDay(from) }),
    ...(to && { [Op.lt]: startOfSgDay(addDays(to, 1)) }),
  }
}

// Filters are combined with AND. status 'active' means "not closed"; dates are inclusive.
function listWhere({ contractorId, liftId, status, severity, overdue, dueFrom, dueTo, raisedFrom, raisedTo }) {
  const and = []
  if (contractorId) and.push({ contractorId })
  if (liftId) and.push({ liftId })
  if (severity) and.push({ severity })
  if (status) and.push({ status: status === 'active' ? { [Op.ne]: 'closed' } : status })
  if (overdue) and.push({ status: { [Op.ne]: 'closed' }, dueDate: { [Op.lt]: sgDate() } })   // same rule as isOverdue()
  if (dueFrom) and.push({ dueDate: { [Op.gte]: dueFrom } })
  if (dueTo) and.push({ dueDate: { [Op.lte]: dueTo } })
  const raised = dayRange(raisedFrom, raisedTo)
  if (raised) and.push({ createdAt: raised })
  return { [Op.and]: and }
}

// Every word must appear somewhere in the defect, so "apex door" finds Apex Lifts door defects.
// Same rule as matchesSearch() on the Defects page, so an export has the rows on screen. It runs
// after the query because defect numbers and lift names are built here, not stored.
function matchesSearch(d, q) {
  const words = String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const text = [
    d.code, d.liftCode, d.liftName, d.item, d.contractorName,
    d.checklistItem?.code, d.checklistItem?.text, d.inspectionCode,
  ].filter(Boolean).join(' ').toLowerCase()
  return words.every((w) => text.includes(w))
}

async function listDefects(filters = {}) {
  const defects = await Defect.findAll({
    where: listWhere(filters),
    include: DEFECT_INCLUDE,
    order: [['dueDate', 'ASC'], ['id', 'ASC']],
  })
  return defects.map(toDefectDto).filter((d) => matchesSearch(d, filters.q))
}

const CSV_COLUMNS = [
  ['Defect', (d) => d.code],
  ['Lift', (d) => d.liftCode],
  ['Location', (d) => d.liftName],
  ['Item', (d) => d.item],
  ['Checklist item', (d) => (d.checklistItem ? `${d.checklistItem.code} ${d.checklistItem.text}` : '')],
  ['Inspection', (d) => d.inspectionCode],
  ['Severity', (d) => d.severity],
  ['Status', (d) => d.status],
  ['Contractor', (d) => d.contractorName],
  ['Raised', (d) => sgDate(d.createdAt)],
  ['Due date', (d) => d.dueDate],
  ['Overdue', (d) => (d.overdue ? 'yes' : 'no')],
  ['Closed', (d) => (d.closedAt ? sgDate(d.closedAt) : '')],
]

// A cell that starts with = + - @ gets an apostrophe, so a spreadsheet never runs typed text
// as a formula.
function csvCell(value) {
  let text = String(value ?? '')
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

async function exportCsv(filters = {}) {
  const defects = await listDefects(filters)
  const header = CSV_COLUMNS.map(([name]) => name).join(',')
  return [header, ...defects.map((d) => CSV_COLUMNS.map(([, read]) => csvCell(read(d))).join(','))].join('\n')
}

// F02.10: every change to the defect, oldest first. Rows are written by createFromInspection(),
// transition() and reassign() (and Jerald's actions through transition()).
// `details` on the "created" entry says where the defect came from; other entries have null.
async function getHistory(defectId, user) {
  const defect = await Defect.findByPk(defectId, { include: DEFECT_INCLUDE })
  assertCanSee(defect, user)
  const d = toDefectDto(defect)

  const events = await DefectEvent.findAll({
    where: { defectId },
    include: [{ model: User, as: 'actor', attributes: ['id', 'name', 'role'] }],
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
  })
  // Only the current company is stored, so once reassigned the first one is left to the notes
  const reassigned = events.some((e) => e.action === 'reassigned')
  const createdDetails = {
    inspectionId: d.inspectionId,
    inspectionCode: d.inspectionCode,
    checklistCode: d.checklistItem?.code ?? null,
    checklistText: d.checklistItem?.text ?? null,
    severity: d.severity,
    dueDate: d.dueDate,
    contractorName: reassigned ? null : d.contractorName,
  }
  return events.map((e) => ({
    id: e.id,
    action: e.action,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    note: e.note,
    details: e.action === 'created' ? createdDetails : null,
    createdAt: e.createdAt,
    actor: e.actor ? { id: e.actor.id, name: e.actor.name, role: e.actor.role } : null,
  }))
}

// ─── Reassignment (F02.4) ─────────────────────────────────────────────────────

// Admin moves a defect to another lift company. The status stays the same, so this does
// not go through transition(). Rules: design/workflow-diagram.md ("Any except closed").
async function reassign(defectId, { contractorId, reason }, user) {
  if (!(reason && reason.trim())) {
    throw appError(422, 'VALIDATION_ERROR', 'A reason is required to reassign a defect')
  }

  await sequelize.transaction(async (transaction) => {
    // Lock the row so a status change or a second reassignment can't interleave with this one
    const defect = await Defect.findByPk(defectId, { transaction, lock: transaction.LOCK.UPDATE })
    if (!defect) throw appError(404, 'NOT_FOUND', 'Defect not found')
    if (defect.status === 'closed') {
      throw appError(409, 'DEFECT_CLOSED', 'A closed defect cannot be reassigned')
    }
    if (defect.contractorId === contractorId) {
      throw appError(422, 'VALIDATION_ERROR', 'The defect is already assigned to this contractor')
    }

    const [from, to] = await Promise.all([
      Contractor.findByPk(defect.contractorId, { attributes: ['id', 'name'], transaction }),
      Contractor.findByPk(contractorId, { attributes: ['id', 'name', 'isActive'], transaction }),
    ])
    if (!to || !to.isActive) {
      throw appError(422, 'VALIDATION_ERROR', 'Choose an active contractor')
    }

    await defect.update({ contractorId }, { transaction })
    await logEvent({
      defectId: defect.id,
      actorId: user.sub,
      action: 'reassigned',
      note: `From ${from ? from.name : 'unknown contractor'} to ${to.name}. Reason: ${reason.trim()}`,
    }, { transaction })
  })

  return getDefect(defectId, user)
}

module.exports = {
  SEVERITY_DUE_DAYS,
  TRANSITIONS,
  findTransition,
  dueDateFor,
  isOverdue,
  dayRange,
  createFromInspection,
  transition,
  listDefects,
  exportCsv,
  getDefect,
  getHistory,
  reassign,
}
