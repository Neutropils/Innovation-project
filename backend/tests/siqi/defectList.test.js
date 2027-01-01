// List filters, CSV report and Overview counts (F02.3, F02.5, F02.8, F02.9, F05.4, F05.6,
// F08.1-F08.4). The database is mocked: these check the query asked for and what is built from it.
jest.mock('../../src/config', () => ({ transaction: jest.fn() }))
jest.mock('../../src/models', () => ({
  Defect: { findAll: jest.fn() },
  Contractor: { findAll: jest.fn() },
  Inspection: { count: jest.fn() },
  DefectEvent: {}, InspectionResult: {}, ChecklistItem: {}, Lift: {}, User: {},
}))
jest.mock('../../src/services/auditService', () => ({ logEvent: jest.fn() }))

const { Op } = require('sequelize')
const { Defect, Contractor, Inspection } = require('../../src/models')
const { listDefects, exportCsv, dueDateFor, isOverdue } = require('../../src/services/defectService')
const { getOverview } = require('../../src/services/overviewService')

// 1 December 2026, 2am in Singapore - still 30 November in UTC
const NOW = new Date('2026-11-30T18:00:00Z')

beforeEach(() => jest.useFakeTimers({ now: NOW }))
afterEach(() => {
  jest.useRealTimers()
  jest.resetAllMocks()
})

function row(overrides = {}) {
  return {
    id: 88, inspectionId: 40, liftId: 7, contractorId: 2,
    description: 'Door sensor not responding', location: 'Car door', severity: 'major', status: 'open',
    dueDate: '2026-12-05', createdAt: new Date('2026-11-27T17:00:00Z'), closedAt: null,
    lift: { liftCode: 'LIFT-0427', block: '512', label: 'Lift A', street: 'Ang Mo Kio Ave 3' },
    contractor: { name: 'Apex Lifts' },
    result: { item: { code: 'B7', section: 'Lift car', description: 'Safety edge and sensor' } },
    inspection: { inspector: { id: 10, name: 'Ivy Tan' } },
    ...overrides,
  }
}
const conditions = () => Defect.findAll.mock.calls[0][0].where[Op.and]

describe('Singapore dates', () => {
  it('sets the due date from the Singapore day', () => {
    expect(dueDateFor('critical', NOW)).toBe('2026-12-02')
  })

  it('flags a defect as overdue as soon as its due date ends in Singapore', () => {
    expect(isOverdue({ status: 'open', dueDate: '2026-11-30' })).toBe(true)
    expect(isOverdue({ status: 'open', dueDate: '2026-12-01' })).toBe(false)
  })
})

describe('listDefects', () => {
  it('has no conditions without filters, and sorts soonest due first', async () => {
    Defect.findAll.mockResolvedValue([row()])
    const [d] = await listDefects()
    expect(conditions()).toEqual([])
    expect(Defect.findAll.mock.calls[0][0].order).toEqual([['dueDate', 'ASC'], ['id', 'ASC']])
    expect(d).toMatchObject({ code: 'DEF-000088', liftName: 'Blk 512 Lift A', contractorName: 'Apex Lifts', checklistItem: { code: 'B7' } })
  })

  it('combines every filter', async () => {
    Defect.findAll.mockResolvedValue([])
    await listDefects({ contractorId: 2, liftId: 7, severity: 'major', status: 'open', dueFrom: '2026-12-01', dueTo: '2026-12-31' })
    expect(conditions()).toEqual([
      { contractorId: 2 }, { liftId: 7 }, { severity: 'major' }, { status: 'open' },
      { dueDate: { [Op.gte]: '2026-12-01' } }, { dueDate: { [Op.lte]: '2026-12-31' } },
    ])
  })

  it('reads "active" as not closed, and overdue by the Singapore date', async () => {
    Defect.findAll.mockResolvedValue([])
    await listDefects({ status: 'active', overdue: true })
    expect(conditions()).toEqual([
      { status: { [Op.ne]: 'closed' } },
      { status: { [Op.ne]: 'closed' }, dueDate: { [Op.lt]: '2026-12-01' } },
    ])
  })

  it('does not filter when overdue is false', async () => {
    Defect.findAll.mockResolvedValue([])
    await listDefects({ overdue: false })
    expect(conditions()).toEqual([])
  })

  it('takes raised dates as whole Singapore days, both ends included', async () => {
    Defect.findAll.mockResolvedValue([])
    await listDefects({ raisedFrom: '2026-11-01', raisedTo: '2026-11-30' })
    expect(conditions()).toEqual([{ createdAt: {
      [Op.gte]: new Date('2026-10-31T16:00:00Z'),
      [Op.lt]: new Date('2026-11-30T16:00:00Z'),
    } }])
  })

  it.each([
    ['apex DOOR', [88]], ['def-000089', [89]], ['B7', [88, 89]], ['ins-000040', [88, 89]], ['apex brake', []],
  ])('search %p needs every word to match', async (q, ids) => {
    Defect.findAll.mockResolvedValue([row(), row({ id: 89, contractor: { name: 'Orion' } })])
    expect((await listDefects({ q })).map((d) => d.id)).toEqual(ids)
  })
})

describe('exportCsv', () => {
  it('has the defect, lift, contractor, deadline, status and dates of each record', async () => {
    Defect.findAll.mockResolvedValue([row({ status: 'closed', closedAt: new Date('2026-11-29T17:00:00Z') })])
    const [header, line] = (await exportCsv()).split('\n')
    expect(header).toBe('Defect,Lift,Location,Item,Checklist item,Inspection,Severity,Status,Contractor,Raised,Due date,Overdue,Closed')
    expect(line).toBe('"DEF-000088","LIFT-0427","Blk 512 Lift A","Door sensor not responding","B7 Safety edge and sensor","INS-000040","major","closed","Apex Lifts","2026-11-28","2026-12-05","no","2026-11-30"')
  })

  it('uses the filters and the search', async () => {
    Defect.findAll.mockResolvedValue([row(), row({ id: 89, description: 'Oil leak' })])
    const csv = await exportCsv({ contractorId: 2, q: 'oil' })
    expect(conditions()).toEqual([{ contractorId: 2 }])
    expect(csv.split('\n')).toHaveLength(2)
    expect(csv).toContain('DEF-000089')
  })

  it('escapes quotes and stops typed text running as a formula', async () => {
    Defect.findAll.mockResolvedValue([row({ description: '=HYPERLINK("x")' })])
    expect(await exportCsv()).toContain('"\'=HYPERLINK(""x"")"')
  })
})

describe('getOverview', () => {
  const CONTRACTORS = [
    { id: 2, name: 'Apex Lifts', isActive: true },
    { id: 3, name: 'Old Lift Co', isActive: false },
    { id: 4, name: 'Retired Lifts', isActive: false },
    { id: 5, name: 'Summit Elevators', isActive: true },
  ]
  beforeEach(() => {
    Contractor.findAll.mockResolvedValue(CONTRACTORS)
    Inspection.count.mockResolvedValue(6)
    Defect.findAll.mockResolvedValue([
      { contractorId: 2, status: 'open', dueDate: '2026-11-30' },
      { contractorId: 2, status: 'pending_verification', dueDate: '2026-12-09' },
      { contractorId: 3, status: 'in_progress', dueDate: '2026-11-01' },
    ])
  })

  it('counts open, overdue, to verify and inspections', async () => {
    expect(await getOverview()).toMatchObject({ from: null, to: null, open: 3, overdue: 2, pendingVerification: 1, inspections: 6 })
    expect(Defect.findAll.mock.calls[0][0].where).toEqual({ status: { [Op.ne]: 'closed' } })
    expect(Inspection.count).toHaveBeenCalledWith({ where: { status: 'submitted' } })
  })

  it('splits each company by status, and the rows add up to the total', async () => {
    const { byContractor, open, overdue } = await getOverview()
    expect(byContractor.map((c) => c.name)).toEqual(['Apex Lifts', 'Old Lift Co', 'Summit Elevators'])
    expect(byContractor[0]).toEqual({
      contractorId: 2, name: 'Apex Lifts', open: 2, overdue: 1,
      byStatus: { open: 1, acknowledged: 0, in_progress: 0, pending_verification: 1 },
    })
    expect(byContractor[2]).toMatchObject({ open: 0, overdue: 0 })
    expect(byContractor.reduce((n, c) => n + c.open, 0)).toBe(open)
    expect(byContractor.reduce((n, c) => n + c.overdue, 0)).toBe(overdue)
  })

  it('narrows defects by the day raised and inspections by the day submitted', async () => {
    await getOverview({ from: '2026-11-01', to: '2026-11-30' })
    const november = { [Op.gte]: new Date('2026-10-31T16:00:00Z'), [Op.lt]: new Date('2026-11-30T16:00:00Z') }
    expect(Defect.findAll.mock.calls[0][0].where.createdAt).toEqual(november)
    expect(Inspection.count.mock.calls[0][0].where.submittedAt).toEqual(november)
  })
})
