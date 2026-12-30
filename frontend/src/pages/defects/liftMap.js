import { localIso, matchesSearch } from './defectDisplay'

// Owner: Si Qi - the rules behind the Lift X-ray (no React here, so they are easy to test).
// Turns defects from GET /api/defects into the story of each part, and says where each
// item of the official 25-item EMS form sits on the drawing (LiftXray.jsx).
// Days are whole numbers counted from today: 0 = today, -30 = 30 days ago, 5 = in 5 days.

// The three sections of the EMS form are the three zones of the drawing.
export const ZONES = [
  { key: 'A', label: 'Motor room', section: 'Motor room' },
  { key: 'B', label: 'Lift car', section: 'Lift car' },
  { key: 'C', label: 'Shaft and pit', section: 'Hoistway and lift pit' },
]

// Checklist code -> short part name and position in the drawing (LiftXray.jsx viewBox).
// `inCar` parts are placed relative to the car, because they travel with it.
export const PARTS = {
  A1: { x: 130, y: 150, name: 'Motor room floor' },
  A2: { x: 215, y: 100, name: 'Traction machine' },
  A3: { x: 65, y: 106, name: 'Controller relays' },
  A4: { x: 182, y: 66, name: 'Bearings' },
  A5: { x: 187, y: 140, name: 'Wire ropes' },
  A6: { x: 266, y: 100, name: 'Machine brake' },
  A7: { x: 335, y: 126, name: 'Governor machine' },
  A8: { x: 380, y: 92, name: 'Anti-crime device' },
  A9: { x: 330, y: 56, name: 'Backup power (ARD)' },
  B1: { x: 104, y: 56, name: 'Car buttons', inCar: true },
  B2: { x: 36, y: 14, name: 'Car fan', inCar: true },
  B3: { x: 88, y: 16, name: 'Car lights', inCar: true },
  B4: { x: 10, y: 32, name: 'Car door', inCar: true },
  B5: { x: 10, y: 86, name: 'Door side gap', inCar: true },
  B6: { x: 36, y: 102, name: 'Door sill', inCar: true },
  B7: { x: 10, y: 59, name: 'Door sensor', inCar: true },
  B8: { x: 108, y: 92, name: 'Ride quality', inCar: true },
  C1: { x: 78, y: 362, name: 'Hall buttons' },
  C2: { x: 112, y: 222, name: 'Landing door locks' },
  C3: { x: 112, y: 266, name: 'Landing door rollers' },
  C4: { x: 112, y: 345, name: 'Self-closing doors' },
  C5: { x: 112, y: 392, name: 'Floor levelling' },
  C6: { x: 72, y: -14, name: 'Car top safety', inCar: true },
  C7: { x: 286, y: 440, name: 'Safety switches' },
  C8: { x: 205, y: 474, name: 'Lift pit' },
}

// Whole days from today to a date. Accepts 'YYYY-MM-DD' (prototype) and a full timestamp
// (backend createdAt / closedAt), which is read as the local calendar day.
export function dayOffset(value, today = localIso()) {
  const iso = String(value).length === 10 ? value : localIso(new Date(value))
  return Math.round((Date.parse(iso) - Date.parse(today)) / 86400000)
}

// The calendar date `offset` days from today, as 'YYYY-MM-DD'
export function dateAt(offset) {
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return localIso(d)
}

const zoneOf = (item) =>
  PARTS[item?.code] ? item.code[0] : ZONES.find((z) => z.section === item?.section)?.key ?? null

// Defects of one lift -> faults, oldest first. All of its history, however old.
//   from / to / due   day numbers; `to` is null while the defect is not closed
//                     (closed with no date = closed just now, in the prototype's approve step)
//   nth               1 = first time, 2 = the same item failed again after being fixed, ...
export function toFaults(defects, today) {
  const faults = defects
    .map((d) => {
      const from = dayOffset(d.createdAt, today)
      const code = d.checklistItem?.code ?? null
      return {
        ...d,
        code_: code,
        part: PARTS[code]?.name ?? d.item ?? d.description,
        zone: zoneOf(d.checklistItem),
        from,
        to: d.status === 'closed' ? (d.closedAt ? dayOffset(d.closedAt, today) : 0) : null,
        due: dayOffset(d.dueDate, today),
      }
    })
    .sort((a, b) => a.from - b.from || a.id - b.id)

  return faults.map((f) => {
    // Only a failure after a fix is a repeat. Two open defects on one item are not.
    const earlier = f.code_
      ? faults.filter((x) => x.id !== f.id && x.code_ === f.code_ && x.to !== null && x.to <= f.from)
      : []
    return {
      ...f,
      nth: earlier.length + 1,
    }
  })
}

// Every time the same item failed on this lift, up to and including `fault`, oldest first
export const historyOf = (fault, faults) =>
  faults.filter((f) => f.id === fault.id || (fault.code_ && f.code_ === fault.code_ && f.to !== null && f.to <= fault.from))

// Every lift that has defects, with what the picker needs. Sorted by who needs a look first:
// repeat faults, then overdue, then open.
export function liftsFrom(defects, today) {
  const byLift = new Map()
  for (const d of defects) {
    if (!byLift.has(d.liftId)) byLift.set(d.liftId, [])
    byLift.get(d.liftId).push(d)
  }
  return [...byLift.entries()]
    .map(([id, list]) => {
      const faults = toFaults(list, today)
      const open = faults.filter((f) => f.to === null)
      return {
        id,
        liftCode: list[0].liftCode,
        liftName: list[0].liftName,
        company: [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0].contractorName,
        defects: list,
        faults,
        open: open.length,
        overdue: open.filter((f) => f.due < 0).length,
        repeat: Math.max(0, ...open.map((f) => (f.nth > 1 ? f.nth : 0))),
      }
    })
    .sort((a, b) => b.repeat - a.repeat || b.overdue - a.overdue || b.open - a.open || String(a.liftCode).localeCompare(String(b.liftCode)))
}

// The list's search rule, plus the short part names shown on the X-ray ("backup power").
// A lift matches when one of its defects does, so searching a part finds the lifts it failed on.
export function matchesLiftSearch(defect, query) {
  const part = PARTS[defect.checklistItem?.code]?.name ?? ''
  return matchesSearch({ ...defect, item: `${defect.item ?? defect.description ?? ''} ${part}` }, query)
}

// Companies in the defects, with how many lifts each has on the X-ray
export function companiesFrom(defects) {
  const byId = new Map()
  for (const d of defects) {
    if (!byId.has(d.contractorId)) byId.set(d.contractorId, { id: d.contractorId, name: d.contractorName, lifts: new Set() })
    byId.get(d.contractorId).lifts.add(d.liftId)
  }
  return [...byId.values()]
    .map(({ id, name, lifts }) => ({ id, name, count: lifts.size }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// "2 days overdue", "due today", "due in 5 days", as seen on `day`
export function dueIn(fault, day = 0) {
  const left = fault.due - day
  if (left < 0) return `${plural(-left, 'day')} overdue`
  return left === 0 ? 'due today' : `due in ${plural(left, 'day')}`
}
