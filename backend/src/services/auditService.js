// Owner: Kwan - audit log (F02.10, F03.10, F07.3)
//
// One append-only table (defect_events) records every important change, with who did it,
// when, what they did and to which record:
//   defect      status changes, reassignments, updates (written by Si Qi's defectService)
//   lift        added, updated, deactivated, reactivated (liftService)
//   contractor  added, updated, deactivated, reactivated (contractorService)
//   user        account added, updated, deactivated, reactivated (userService)
//   import      a bulk lift import that saved rows (liftService.importLifts)
//
// CONTRACT (agreed in the skeleton PR - don't change the signature without telling the team):
//   logEvent({ defectId, actorId, action, fromStatus, toStatus, note }, { transaction })
//     defectId    the defect, for defect events
//     actorId     users.id of who did it, or null for a system action
//     action      short verb: 'created', 'status_change', 'reassigned', 'update_posted', ...
//     fromStatus / toStatus   for status changes, otherwise omit
//     note        free text, e.g. a rejection reason or what changed
//   For other records pass recordType, recordId and recordLabel instead of defectId.
//   Returns the created DefectEvent.
//
// Pass the caller's transaction so the event is rolled back with the change it records:
// a change is never saved without its audit entry, and never logged if it failed.
const { Op } = require('sequelize')
const { DefectEvent, Defect, Lift, User } = require('../models')

async function logEvent(
  { defectId = null, actorId = null, action, fromStatus = null, toStatus = null, note = null, recordType, recordId, recordLabel = null },
  { transaction } = {}
) {
  return DefectEvent.create({
    defectId,
    actorId,
    action,
    fromStatus,
    toStatus,
    note,
    // Existing callers only pass defectId, so those stay defect events
    recordType: recordType ?? 'defect',
    recordId: recordId ?? defectId,
    recordLabel,
  }, { transaction })
}

// ─── Describing an update ─────────────────────────────────────────────────────

const shown = (value) => (value === null || value === undefined || value === '' ? '(blank)' : String(value))

// What an update changed, as one event: { action, note }, or null when nothing changed
// (saving a form without editing it is not worth an audit entry).
//   before   the record's values before the update
//   changes  the values sent in the update (fields left out are unchanged)
//   fields   { field: 'Label' } for every field worth naming in the note
//   format   optional (field, value) -> text, e.g. a contractor id -> its name
// isActive is the action itself: 'deactivated' / 'reactivated'; anything else is 'updated'.
function describeUpdate(before, changes, fields, format = (field, value) => value) {
  const lines = Object.entries(fields)
    .filter(([field]) => changes[field] !== undefined && shown(changes[field]) !== shown(before[field]))
    .map(([field, label]) => `${label}: ${shown(format(field, before[field]))} → ${shown(format(field, changes[field]))}`)
  const activeChanged = changes.isActive !== undefined && changes.isActive !== before.isActive

  if (lines.length === 0 && !activeChanged) return null
  let action = 'updated'
  if (activeChanged) action = changes.isActive ? 'reactivated' : 'deactivated'
  return { action, note: lines.length > 0 ? lines.join('; ') : null }
}

// ─── Reading the log (GET /api/audit-events, admin only) ──────────────────────

const defectCode = (id) => `DEF-${String(id).padStart(6, '0')}`
const escapeLike = (text) => text.replace(/[\\%_]/g, (c) => `\\${c}`)

// EMS works in Singapore, so "from 2 Jan to 3 Jan" means Singapore days, whatever time zone
// the server runs in. Returns the UTC instant a Singapore day starts.
const sgDayStart = (isoDate) => new Date(`${isoDate}T00:00:00+08:00`)
const DAY_MS = 24 * 60 * 60 * 1000

function toApi(event) {
  const isDefect = event.recordType === 'defect'
  return {
    id: event.id,
    at: event.createdAt,
    action: event.action,
    recordType: event.recordType,
    recordId: event.recordId,
    // A defect's code comes from its id, so it is not stored; other records keep their name then
    recordLabel: isDefect && event.defectId ? defectCode(event.defectId) : event.recordLabel,
    liftCode: isDefect ? event.defect?.lift?.liftCode ?? null : null,
    actor: event.actor ? { id: event.actor.id, name: event.actor.name, role: event.actor.role } : null,
    fromStatus: event.fromStatus,
    toStatus: event.toStatus,
    note: event.note,
  }
}

// Newest first, a page at a time.
//   recordType  only that kind of record
//   from / to   Singapore dates, inclusive (YYYY-MM-DD)
//   q           a defect code (DEF-000012 or DEF-12) finds that defect's events; other text is
//               matched against the record name, the note, who did it, and a defect's lift code
async function listEvents({ recordType, from, to, q, page = 1, pageSize = 30 } = {}) {
  const where = {}
  if (recordType) where.recordType = recordType
  if (from || to) {
    where.createdAt = {}
    if (from) where.createdAt[Op.gte] = sgDayStart(from)
    if (to) where.createdAt[Op.lt] = new Date(sgDayStart(to).getTime() + DAY_MS)
  }

  if (q) {
    const defectMatch = q.match(/^DEF-?0*(\d+)$/i)
    if (defectMatch) {
      where.defectId = Number(defectMatch[1])
    } else {
      const like = { [Op.iLike]: `%${escapeLike(q)}%` }
      // Defect events store no lift code, so find the defects on matching lifts first
      const defectsOnLift = await Defect.findAll({
        attributes: ['id'],
        include: [{ model: Lift, as: 'lift', attributes: [], where: { liftCode: like } }],
        raw: true,
      })
      where[Op.or] = [
        { recordLabel: like },
        { note: like },
        { '$actor.name$': like },
        ...(defectsOnLift.length > 0 ? [{ defectId: defectsOnLift.map((d) => d.id) }] : []),
      ]
    }
  }

  const { rows, count } = await DefectEvent.findAndCountAll({
    where,
    include: [
      { model: User, as: 'actor', attributes: ['id', 'name', 'role'] },
      { model: Defect, as: 'defect', attributes: ['id'], include: [{ model: Lift, as: 'lift', attributes: ['liftCode'] }] },
    ],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  })
  return { items: rows.map(toApi), total: count, page, pageSize }
}

module.exports = { logEvent, describeUpdate, listEvents, toApi }
