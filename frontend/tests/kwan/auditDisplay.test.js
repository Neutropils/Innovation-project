import { describeEvent, formatWhen, recordLink } from '@/pages/admin/auditDisplay'

// F07.3: how each audit event is worded on the Admin > Audit tab

const ADMIN = { id: 3, name: 'Aisha Rahman', role: 'admin' }
const event = (fields) => ({
  id: 1, at: '2027-01-02T02:15:00Z', actor: ADMIN, recordId: null, recordLabel: null, liftCode: null,
  fromStatus: null, toStatus: null, note: null, ...fields,
})

describe('describeEvent', () => {
  it('names who did it, their role, what they did and to which record', () => {
    expect(describeEvent(event({ action: 'created', recordType: 'lift', recordId: 7, recordLabel: 'LIFT-0427' })))
      .toEqual({ who: 'Aisha Rahman', role: 'Admin', what: 'added lift LIFT-0427', detail: null })
  })

  it('words each register action', () => {
    const what = (fields) => describeEvent(event(fields)).what
    expect(what({ action: 'updated', recordType: 'contractor', recordLabel: 'Apex Lifts' })).toBe('updated contractor Apex Lifts')
    expect(what({ action: 'deactivated', recordType: 'user', recordLabel: 'ivy@ems.example' })).toBe('deactivated the account ivy@ems.example')
    expect(what({ action: 'reactivated', recordType: 'lift', recordLabel: 'LIFT-0428' })).toBe('reactivated lift LIFT-0428')
    expect(what({ action: 'imported', recordType: 'import', recordLabel: 'lifts.csv' })).toBe('imported lifts from lifts.csv')
  })

  it('words defect events with the lift and the status labels', () => {
    const what = (fields) => describeEvent(event({ recordType: 'defect', recordId: 12, recordLabel: 'DEF-000012', liftCode: 'LIFT-0427', ...fields })).what
    expect(what({ action: 'created', toStatus: 'open' })).toBe('raised DEF-000012 on LIFT-0427')
    expect(what({ action: 'status_change', fromStatus: 'pending_verification', toStatus: 'in_progress' }))
      .toBe('moved DEF-000012 on LIFT-0427 from Pending verification to In progress')
    expect(what({ action: 'status_change', toStatus: 'closed' })).toBe('set DEF-000012 on LIFT-0427 to Closed')
    expect(what({ action: 'reassigned' })).toBe('reassigned DEF-000012 on LIFT-0427')
  })

  it('shows the note underneath', () => {
    expect(describeEvent(event({ action: 'updated', recordType: 'lift', recordLabel: 'LIFT-0427', note: 'Street: A → B' })).detail).toBe('Street: A → B')
  })

  it('calls an event with no actor a system action', () => {
    expect(describeEvent(event({ actor: null, action: 'created', recordType: 'defect', recordLabel: 'DEF-000012' })))
      .toMatchObject({ who: 'System', role: null })
  })

  it('still reads sensibly for an action it does not know', () => {
    expect(describeEvent(event({ action: 'photo_removed', recordType: 'defect', recordLabel: 'DEF-000012' })).what).toBe('photo removed DEF-000012')
  })
})

describe('formatWhen', () => {
  it('shows the time in Singapore, whatever the browser’s time zone', () => {
    expect(formatWhen('2027-01-02T02:15:00Z')).toBe('2 Jan 2027, 10:15 am')
    expect(formatWhen('2027-01-02T17:05:00Z')).toBe('3 Jan 2027, 1:05 am') // already the next day in Singapore
  })
})

describe('recordLink', () => {
  it('opens a defect, or the lift in the register, and nothing for the rest', () => {
    expect(recordLink({ recordType: 'defect', recordId: 12 })).toBe('/defects/12')
    expect(recordLink({ recordType: 'lift', recordId: 7, recordLabel: 'LIFT-0427' })).toBe('/admin?tab=lifts&q=LIFT-0427')
    expect(recordLink({ recordType: 'user', recordId: 4, recordLabel: 'x@y.z' })).toBeNull()
    expect(recordLink({ recordType: 'import', recordLabel: 'lifts.csv' })).toBeNull()
  })
})
