// Owner: Kwan - how the Admin > Audit tab words each audit event (F07.3).
// Pure functions, so the wording is unit-tested without rendering the page.
//
// An event from GET /api/audit-events looks like:
//   { id, at, action, recordType, recordId, recordLabel, liftCode, actor: { name, role } | null,
//     fromStatus, toStatus, note }

// The record-type filter on the tab ('' = everything)
export const RECORD_FILTERS = [
  { value: '', label: 'Everything' },
  { value: 'defect', label: 'Defects' },
  { value: 'lift', label: 'Lifts' },
  { value: 'contractor', label: 'Contractors' },
  { value: 'user', label: 'User accounts' },
  { value: 'import', label: 'Imports' },
]

const STATUS_LABELS = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  in_progress: 'In progress',
  pending_verification: 'Pending verification',
  closed: 'Closed',
}
const statusLabel = (status) => STATUS_LABELS[status] ?? status

const ROLE_LABELS = { admin: 'Admin', inspector: 'Inspector', contractor: 'Contractor', member: 'Member' }

// How the changed record is named in a sentence: "lift LIFT-0427", "DEF-000012 on LIFT-0427"
function recordText({ recordType, recordLabel, liftCode }) {
  const name = recordLabel ?? 'a deleted record'
  switch (recordType) {
    case 'defect': return liftCode ? `${name} on ${liftCode}` : name
    case 'lift': return `lift ${name}`
    case 'contractor': return `contractor ${name}`
    case 'user': return `the account ${name}`
    case 'import': return `lifts from ${name}`
    default: return name
  }
}

// The verb for each action, with the record. Unknown actions (a teammate adding a new one)
// still read sensibly: "status_change" -> "status change".
function whatHappened(event) {
  const record = recordText(event)
  switch (event.action) {
    case 'created': return event.recordType === 'defect' ? `raised ${record}` : `added ${record}`
    case 'updated': return `updated ${record}`
    case 'deactivated': return `deactivated ${record}`
    case 'reactivated': return `reactivated ${record}`
    case 'imported': return `imported ${record}`
    case 'reassigned': return `reassigned ${record}`
    case 'update_posted': return `posted an update on ${record}`
    case 'status_change':
      return event.fromStatus
        ? `moved ${record} from ${statusLabel(event.fromStatus)} to ${statusLabel(event.toStatus)}`
        : `set ${record} to ${statusLabel(event.toStatus)}`
    default: return `${String(event.action).replace(/_/g, ' ')} ${record}`
  }
}

// { who, what, detail } - the page shows "<who> <what>" with <detail> underneath.
// No actor means the system did it (e.g. a defect raised automatically from an inspection).
export function describeEvent(event) {
  const who = event.actor ? event.actor.name : 'System'
  const role = event.actor ? ROLE_LABELS[event.actor.role] ?? event.actor.role : null
  return { who, role, what: whatHappened(event), detail: event.note || null }
}

// Times are shown in Singapore time wherever the admin is: "2 Jan 2027, 10:15 am"
const WHEN = new Intl.DateTimeFormat('en-SG', {
  timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
})
export const formatWhen = (at) => WHEN.format(new Date(at)).replace(/\b(AM|PM)\b/, (m) => m.toLowerCase())

// Where "View" goes for an event, or null when there is nothing to open
export function recordLink({ recordType, recordId, recordLabel }) {
  if (recordType === 'defect' && recordId) return `/defects/${recordId}`
  if (recordType === 'lift' && recordLabel) return `/admin?tab=lifts&q=${encodeURIComponent(recordLabel)}`
  return null
}
