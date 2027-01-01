// Prototype demo data for the EMS (admin) pages - fictional contractors, lifts and defects.
import { localIso, matchesSearch } from '@/pages/defects/defectDisplay'

// Dates are relative to today so the overdue flags stay realistic whenever the demo runs.
// Shapes match the planned API (design/feature-dependencies.md "Endpoints").

export const CONTRACTORS = [
  { id: 1, name: 'Apex Lifts' },
  { id: 2, name: 'Summit Elevators' },
  { id: 3, name: 'Orion Lift Services' },
  { id: 4, name: 'Meridian Vertical' },
]

// Days until due by severity - mirrors SEVERITY_DUE_DAYS placeholders (TBC with EMS)
export const SEVERITY_DUE_DAYS = { critical: 1, major: 7, minor: 14 }

// 'YYYY-MM-DD' `offset` days from today (every demo date is written with this)
export const day = (offset) => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return localIso(d)
}

// [id, liftCode, liftName, item, severity, status, contractorId, createdDaysAgo, closedDaysAgo]
// Due date = created + SEVERITY_DUE_DAYS, so overdue falls out of the data naturally.
const ROWS = [
  [97, 'LIFT-0428', 'Blk 512 Lift B', 'Hall button on level 5 does not light up', 'minor', 'in_progress', 1, 16],
  [96, 'LIFT-0764', 'Blk 905 Lift C', 'Car jerks when it stops', 'major', 'in_progress', 3, 6],
  [95, 'LIFT-0764', 'Blk 905 Lift C', 'Landing door lock rattling on level 2', 'major', 'acknowledged', 3, 2],
  [94, 'LIFT-0640', 'Blk 415 Lift A', 'Oil leaking from the traction machine', 'critical', 'acknowledged', 2, 1],
  [93, 'LIFT-0761', 'Blk 902 Lift A', 'Car buttons slow to respond', 'minor', 'open', 3, 4],
  [92, 'LIFT-0855', 'Blk 640 Lift B', 'Standing water in the lift pit', 'minor', 'in_progress', 4, 8],
  [91, 'LIFT-0519', 'Blk 330 Lift D', 'Anti-crime device not recording', 'major', 'open', 2, 4],
  [88, 'LIFT-0427', 'Blk 512 Lift A', 'Door sensor not responding', 'major', 'open', 1, 2],
  [81, 'LIFT-0311', 'Blk 208 Lift B', 'Machine brake wear beyond limit', 'critical', 'in_progress', 1, 4],
  [79, 'LIFT-0427', 'Blk 512 Lift A', 'Car lighting flickering', 'minor', 'acknowledged', 1, 6],
  [74, 'LIFT-0102', 'Blk 101 Lift A', 'Landing door gap too wide', 'major', 'pending_verification', 1, 9],
  [72, 'LIFT-0518', 'Blk 330 Lift C', 'Alarm button intercom silent', 'critical', 'open', 2, 3],
  [70, 'LIFT-0519', 'Blk 330 Lift D', 'Levelling off by 15 mm', 'major', 'in_progress', 2, 10],
  [66, 'LIFT-0640', 'Blk 415 Lift A', 'Car top safety netting torn', 'minor', 'pending_verification', 2, 12],
  [63, 'LIFT-0233', 'Blk 77 Lift B', 'Controller relays humming loudly', 'major', 'open', 3, 1],
  [60, 'LIFT-0233', 'Blk 77 Lift B', 'ARD battery past replacement date', 'critical', 'acknowledged', 3, 5],
  [57, 'LIFT-0761', 'Blk 902 Lift A', 'Car fan grille loose', 'minor', 'in_progress', 3, 20],
  [52, 'LIFT-0855', 'Blk 640 Lift B', 'Governor machine grinding noise', 'major', 'open', 4, 0],
  [49, 'LIFT-0102', 'Blk 101 Lift A', 'Car door edge rubber torn', 'minor', 'closed', 1, 18, 7],
  [45, 'LIFT-0518', 'Blk 330 Lift C', 'Debris in the lift pit', 'minor', 'closed', 2, 25, 15],
  [41, 'LIFT-0855', 'Blk 640 Lift B', 'Governor rope showing red dust', 'major', 'closed', 4, 40, 34],
  // Earlier failures of items that are open again above - the repeat faults on the Lift X-ray
  [38, 'LIFT-0427', 'Blk 512 Lift A', 'Door sensor slow to respond', 'major', 'closed', 1, 47, 41],
  [35, 'LIFT-0233', 'Blk 77 Lift B', 'ARD battery not charging', 'critical', 'closed', 3, 60, 55],
  [33, 'LIFT-0311', 'Blk 208 Lift B', 'Oil on the machine brake lining', 'critical', 'closed', 1, 70, 68],
  [30, 'LIFT-0427', 'Blk 512 Lift A', 'Doors did not reopen on contact', 'major', 'closed', 1, 84, 78],
  [39, 'LIFT-0519', 'Blk 330 Lift D', 'Car stops 20 mm above level 4', 'major', 'closed', 2, 45, 40],
  [34, 'LIFT-0764', 'Blk 905 Lift C', 'Car jerks between floors', 'major', 'closed', 3, 63, 57],
  // Fixed once and fine since
  [47, 'LIFT-0233', 'Blk 77 Lift B', 'Packaging left on the motor room floor', 'minor', 'closed', 3, 20, 14],
  [46, 'LIFT-0311', 'Blk 208 Lift B', 'Level 7 car button sticking', 'minor', 'closed', 1, 22, 12],
  [44, 'LIFT-0518', 'Blk 330 Lift C', 'Gap between car sill and landing sill too wide', 'major', 'closed', 2, 28, 22],
  [43, 'LIFT-0427', 'Blk 512 Lift A', 'Rubbish in the lift pit', 'minor', 'closed', 1, 30, 22],
  [42, 'LIFT-0640', 'Blk 415 Lift A', 'Car light diffuser cracked', 'minor', 'closed', 2, 35, 27],
  [40, 'LIFT-0102', 'Blk 101 Lift A', 'Bearing noise in the motor room', 'major', 'closed', 1, 43, 38],
  [37, 'LIFT-0428', 'Blk 512 Lift B', 'Level 3 landing door does not close by itself', 'major', 'closed', 1, 52, 46],
  [36, 'LIFT-0427', 'Blk 512 Lift A', 'Controller relays humming', 'major', 'closed', 1, 55, 50],
  [32, 'LIFT-0855', 'Blk 640 Lift B', 'Tools left on top of the car', 'minor', 'closed', 4, 74, 66],
  [31, 'LIFT-0764', 'Blk 905 Lift C', 'Door side gap wider than 10 mm', 'major', 'closed', 3, 78, 72],
  [28, 'LIFT-0761', 'Blk 902 Lift A', 'Car door scraping when it opens', 'minor', 'closed', 3, 88, 79],
  [26, 'LIFT-0427', 'Blk 512 Lift A', 'Red dust on the main rope', 'major', 'closed', 1, 140, 134],
  [25, 'LIFT-0427', 'Blk 512 Lift A', 'Level 9 car button not lighting up', 'minor', 'closed', 1, 210, 201],
]

// Lift ids in the demo lift register (prototype/registerData.js LIFT_ROWS), so the Defects
// page's Lift filter (?liftId=) matches the lifts it lists.
const LIFT_IDS = {
  'LIFT-0427': 1, 'LIFT-0428': 2, 'LIFT-0764': 12, 'LIFT-0311': 3, 'LIFT-0102': 4, 'LIFT-0518': 5, 'LIFT-0519': 6,
  'LIFT-0640': 7, 'LIFT-0233': 8, 'LIFT-0761': 9, 'LIFT-0855': 10,
}

export const DEFECTS = ROWS.map(([id, liftCode, liftName, item, severity, status, contractorId, ago, closedAgo]) => ({
  id,
  code: `DEF-${String(id).padStart(6, '0')}`,
  liftId: LIFT_IDS[liftCode],
  liftCode,
  liftName,
  item,
  severity,
  status,
  contractorId,
  contractorName: CONTRACTORS.find((c) => c.id === contractorId).name,
  createdAt: day(-ago),
  dueDate: day(-ago + SEVERITY_DUE_DAYS[severity]),
  closedAt: closedAgo === undefined ? null : day(-closedAgo),
}))

// The not-closed statuses, in workflow order - the per-contractor breakdown on the Overview (F08.3)
export const ACTIVE_STATUSES = ['open', 'acknowledged', 'in_progress', 'pending_verification']

export const isOverdue = (d, today = day(0)) => d.status !== 'closed' && d.dueDate < today

// Inclusive 'YYYY-MM-DD' dates; either end may be left out
export const inRange = (date, from, to) => (!from || date >= from) && (!to || date <= to)

// GET /api/defects?contractorId=&liftId=&status=&severity=&overdue=&dueFrom=&dueTo=&raisedFrom=&raisedTo=&q=
// dueFrom / dueTo are 'YYYY-MM-DD' and inclusive (F02.8 due date, F05.6 report date range).
export function queryDefects(params = {}) {
  return DEFECTS.filter((d) =>
    matchesSearch(d, params.q) &&
    (!params.contractorId || d.contractorId === Number(params.contractorId)) &&
    (!params.liftId || d.liftId === Number(params.liftId)) &&
    inRange(d.dueDate, params.dueFrom, params.dueTo) &&
    inRange(d.createdAt, params.raisedFrom, params.raisedTo) &&
    (!params.status || (params.status === 'active' ? d.status !== 'closed' : d.status === params.status)) &&
    (!params.severity || d.severity === params.severity) &&
    (String(params.overdue) !== 'true' || isOverdue(d))
  ).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

// GET /api/overview?from=&to=  (twin of backend/src/services/overviewService.js)
// `inspections` is the number submitted in the period (F08.4) - mockApi counts it from the
// prototype inspection records (inspectionRecords.js countSubmittedInspections).
export function overview({ from, to } = {}, inspections = 0) {
  const list = DEFECTS.filter((d) => inRange(d.createdAt, from, to))
  const count = (fn) => list.filter(fn).length
  return {
    from: from ?? null,
    to: to ?? null,
    open: count((d) => d.status !== 'closed'),
    overdue: count((d) => isOverdue(d)),
    pendingVerification: count((d) => d.status === 'pending_verification'),
    inspections,
    byContractor: CONTRACTORS.map((c) => ({
      contractorId: c.id,
      name: c.name,
      open: count((d) => d.contractorId === c.id && d.status !== 'closed'),
      overdue: count((d) => d.contractorId === c.id && isOverdue(d)),
      // F08.3: their not-closed defects by status
      byStatus: Object.fromEntries(ACTIVE_STATUSES.map((s) => [s, count((d) => d.contractorId === c.id && d.status === s)])),
    })),
  }
}

// GET /api/defects/export - CSV of the filtered list
export function defectsCsv(params) {
  const header = ['Defect', 'Lift', 'Location', 'Item', 'Checklist item', 'Inspection', 'Severity', 'Status', 'Contractor', 'Raised', 'Due date', 'Overdue', 'Closed']
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const checklist = (d) => (d.checklistItem ? `${d.checklistItem.code} ${d.checklistItem.text}` : '')
  const lines = queryDefects(params).map((d) =>
    [d.code, d.liftCode, d.liftName, d.item, checklist(d), d.inspectionCode, d.severity, d.status, d.contractorName, d.createdAt, d.dueDate, isOverdue(d) ? 'yes' : 'no', d.closedAt].map(cell).join(',')
  )
  return [header.join(','), ...lines].join('\n')
}

export const EMPTY_OVERVIEW = ({ from, to } = {}) => ({
  from: from ?? null, to: to ?? null, open: 0, overdue: 0, pendingVerification: 0, inspections: 0,
  byContractor: CONTRACTORS.map((c) => ({
    contractorId: c.id, name: c.name, open: 0, overdue: 0,
    byStatus: Object.fromEntries(ACTIVE_STATUSES.map((s) => [s, 0])),
  })),
})
