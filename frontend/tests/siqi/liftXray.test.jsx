import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import App from '@/App'
import api from '@/api'
import { groupByDue } from '@/pages/overview/DueList'
import { PARTS, companiesFrom, dateAt, dayOffset, dueIn, historyOf, liftsFrom, matchesLiftSearch, toFaults } from '@/pages/defects/liftMap'
import { CONTRACTORS, DEFECTS, isOverdue, overview, queryDefects } from '@/prototype/mockData'
import { CHECKLIST } from '@/prototype/inspectionRecords'

jest.mock('@/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }))

const ok = (data) => Promise.resolve({ data: { success: true, data } })
function serveDemoData() {
  api.get.mockImplementation((url, { params = {} } = {}) => {
    if (url === '/overview') return ok(overview(params))
    if (url === '/defects') return ok(queryDefects(params))
    if (url === '/contractors') return ok(CONTRACTORS)
    return ok([])
  })
}

function renderAt(path) {
  const payload = btoa(JSON.stringify({ sub: 1, name: 'Aisha Rahman', email: 'admin@demo.ems', role: 'admin', contractorId: null }))
  localStorage.setItem('app_token', `x.${payload}.x`)
  return render(
    <MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>
  )
}
const lifts = () => screen.findByRole('list', { name: 'Lifts' })
const lift427 = '/defects?view=xray&liftId=1'

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  jest.resetAllMocks()
})

// Smallest defect the rules need
const make = (id, from, to, over = {}) => ({
  id, liftId: 1, liftCode: 'LIFT-0001', liftName: 'Blk 1 Lift A', contractorId: 1, contractorName: 'Apex Lifts',
  item: 'Door sensor', severity: 'major', status: to === null ? 'open' : 'closed',
  createdAt: dateAt(from), closedAt: to === null ? null : dateAt(to), dueDate: dateAt(from + 7),
  checklistItem: { code: 'B7', section: 'Lift car' }, ...over,
})

describe('Lift X-ray rules', () => {
  it('has a place on the drawing for every item on the official form', () => {
    expect(Object.keys(PARTS).sort()).toEqual(CHECKLIST.map((i) => i.code).sort())
  })

  it('counts a failure as a repeat only after the earlier one was fixed', () => {
    const [first, second, third] = toFaults([make(3, -9, null), make(1, -84, -78), make(2, -47, -41)])
    expect([first.nth, second.nth, third.nth]).toEqual([1, 2, 3])
    // Both still open, or a different item: not repeats
    expect(toFaults([make(1, -10, null), make(2, -5, null)]).map((f) => f.nth)).toEqual([1, 1])
    expect(toFaults([make(1, -10, -8, { checklistItem: { code: 'B3' } }), make(2, -5, null)])[1].nth).toBe(1)
  })

  it('gives a part its own history only', () => {
    const faults = toFaults([make(1, -84, -78), make(2, -47, -41, { checklistItem: { code: 'B3' } }), make(3, -9, null)])
    expect(historyOf(faults[2], faults).map((f) => f.id)).toEqual([1, 3])
  })

  it('keeps the whole history, however old', () => {
    const faults = toFaults([make(1, -400, -390), make(2, -5, null)])
    expect(faults.map((f) => [f.id, f.nth])).toEqual([[1, 1], [2, 2]])
  })

  it('treats a defect approved a moment ago as fixed today', () => {
    expect(toFaults([make(1, -9, -1, { closedAt: null })])[0].to).toBe(0)
  })

  it('reads backend timestamps as local calendar days', () => {
    const now = new Date()
    now.setHours(0, 30, 0, 0)
    expect(dayOffset(now.toISOString())).toBe(0)
  })

  it('still lists a defect whose checklist code is not on the drawing', () => {
    const [f] = toFaults([make(1, -2, null, { checklistItem: { code: 'LC-02', section: 'Lift car' } })])
    expect(f).toMatchObject({ part: 'Door sensor', zone: 'B' })
    expect(toFaults([make(1, -2, null, { checklistItem: undefined })])[0]).toMatchObject({ zone: null, nth: 1 })
  })

  it('puts lifts with repeat faults first and counts lifts per company', () => {
    expect(liftsFrom(DEFECTS)[0]).toMatchObject({ liftCode: 'LIFT-0427', repeat: 3 })
    expect(companiesFrom(DEFECTS).find((c) => c.name === 'Apex Lifts').count)
      .toBe(new Set(DEFECTS.filter((d) => d.contractorId === 1).map((d) => d.liftId)).size)
  })

  it('searches the part names shown on the X-ray as well', () => {
    const found = DEFECTS.filter((d) => matchesLiftSearch(d, 'orion backup power'))
    expect(found.map((d) => d.id).sort()).toEqual([35, 60])
  })

  it('words due dates correctly', () => {
    expect([0, 5, 6].map((d) => dueIn({ due: 5 }, d))).toEqual(['due in 5 days', 'due today', '1 day overdue'])
  })
})

describe('Lift X-ray view (F02.8-F02.10)', () => {
  it('opens from the list on the worst repeat fault, with its story in plain words', async () => {
    serveDemoData()
    renderAt('/defects')
    await userEvent.click(await screen.findByRole('link', { name: 'Lift X-ray' }))
    expect(await screen.findByRole('heading', { name: 'Door sensor: broken again after 2 repairs' })).toBeInTheDocument()
    const steps = within(screen.getByRole('list', { name: 'What happened to: Door sensor' })).getAllByRole('listitem')
    expect(steps.map((s) => s.textContent.match(/Failed inspection|Failed again|Fixed/)[0]))
      .toEqual(['Failed inspection', 'Fixed', 'Failed again', 'Fixed', 'Failed again'])
    expect(screen.getByRole('link', { name: 'Open DEF-000088' })).toHaveAttribute('href', '/defects/88')
  })

  it('numbers each pin like its row, and names the selected part', async () => {
    serveDemoData()
    renderAt(lift427)
    const lights = await screen.findByRole('button', { name: /^2\s*Car lights/ })
    expect(within(screen.getByTestId('pin-B7')).getByText('1')).toBeInTheDocument()
    expect(within(screen.getByTestId('pin-B7')).getByText('Door sensor')).toBeInTheDocument()
    expect(within(screen.getByTestId('pin-B3')).queryByText('Car lights')).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('pin-B3'))
    expect(lights).toHaveAttribute('aria-expanded', 'true')
    expect(within(screen.getByTestId('pin-B3')).getByText('Car lights')).toBeInTheDocument()
  })

  it('lists parts that were fixed and have not failed again', async () => {
    serveDemoData()
    renderAt('/defects?view=xray&liftId=5')
    expect(await screen.findByRole('heading', { name: 'Fixed before' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Lift pit/ })).toHaveAttribute('href', '/defects/45')
  })

  it('shows the latest fixed parts, then all of them', async () => {
    serveDemoData()
    renderAt(lift427)
    await userEvent.click(await screen.findByRole('button', { name: 'Show all 4 fixed' }))
    expect(screen.getByRole('link', { name: /Level 9 car button/ })).toHaveAttribute('href', '/defects/25')
  })

  it('finds lifts by company and part in one search', async () => {
    serveDemoData()
    renderAt('/defects?view=xray')
    await lifts()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search lifts' }), 'apex brake')
    const cards = within(await lifts()).getAllByRole('button')
    expect(cards).toHaveLength(1)
    expect(cards[0]).toHaveTextContent('Blk 208 Lift B')
    expect(cards[0]).toHaveAttribute('aria-pressed', 'true')
  })

  it('filters lifts by company', async () => {
    serveDemoData()
    renderAt('/defects?view=xray')
    await lifts()
    await userEvent.selectOptions(screen.getByLabelText('Lift company'), screen.getByRole('option', { name: /^Summit Elevators/ }))
    const cards = within(await lifts()).getAllByRole('button')
    expect(cards.length).toBeGreaterThan(0)
    expect(cards.every((c) => c.textContent.includes('Summit Elevators'))).toBe(true)
  })

  it('carries the search over when switching between List and X-ray', async () => {
    serveDemoData()
    renderAt('/defects?q=LIFT-0233&severity=critical')
    await userEvent.click(await screen.findByRole('link', { name: 'Lift X-ray' }))
    expect(await screen.findByRole('searchbox', { name: 'Search lifts' })).toHaveValue('LIFT-0233')
    await userEvent.click(screen.getByRole('link', { name: 'List' }))
    expect(await screen.findByRole('searchbox', { name: 'Search defects' })).toHaveValue('LIFT-0233')
    expect(await screen.findByRole('button', { name: 'Remove filter: Critical' })).toBeInTheDocument()
  })

  it('says when no lift matches, and gets back to all lifts', async () => {
    serveDemoData()
    renderAt('/defects?view=xray&q=zzzz')
    expect(await screen.findByText('No lifts match')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show all lifts' }))
    expect(await lifts()).toBeInTheDocument()
  })

  it('shows each lift code, so two lifts with the same name can be told apart', async () => {
    const base = { ...DEFECTS.find((d) => d.status === 'open'), liftName: 'Blk 512 Hougang Avenue 10' }
    const twins = [{ ...base, id: 901, liftId: 901, liftCode: 'LIFT-0901' }, { ...base, id: 902, liftId: 902, liftCode: 'LIFT-0902' }]
    api.get.mockImplementation((url) => ok(url === '/defects' ? twins : url === '/overview' ? overview() : []))
    const xray = renderAt('/defects?view=xray')
    const cards = within(await lifts())
    expect(cards.getByRole('button', { name: /LIFT-0901/ })).toBeInTheDocument()
    expect(cards.getByRole('button', { name: /LIFT-0902/ })).toBeInTheDocument()
    xray.unmount()

    renderAt('/overview')
    expect(await screen.findByRole('link', { name: /LIFT-0901/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /LIFT-0902/ })).toBeInTheDocument()
  })

  it('shows the first lifts, then all of them', async () => {
    serveDemoData()
    renderAt('/defects?view=xray')
    const total = liftsFrom(DEFECTS).length
    expect(within(await lifts()).getAllByRole('button')).toHaveLength(4)
    await userEvent.click(screen.getByRole('button', { name: `Show all ${total} lifts` }))
    expect(within(await lifts()).getAllByRole('button')).toHaveLength(total)
  })

  it('shows an error with a working retry, and an empty state', async () => {
    api.get.mockRejectedValueOnce(new Error('fail'))
    const first = renderAt('/defects?view=xray')
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the lift')
    api.get.mockImplementation(() => ok([]))
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No defects yet')).toBeInTheDocument()
    first.unmount()
  })
})

describe('Fix first on the Overview (F02.9, F08.1, F08.2)', () => {
  const active = DEFECTS.filter((d) => d.status !== 'closed')

  it('lists open defects as overdue, due this week and due later', async () => {
    serveDemoData()
    renderAt('/overview')
    const overdue = active.filter((d) => isOverdue(d)).length
    const rows = within(await screen.findByRole('list', { name: `Overdue (${overdue})` })).getAllByRole('link')
    expect(rows).toHaveLength(4)
    expect(rows[0]).toHaveTextContent(/Car fan.*Blk 902 Lift A.*6 days overdue/)
    expect(screen.getByRole('heading', { name: /^Due in the next 7 days \(/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Due later \(/ })).toBeInTheDocument()
  })

  it('puts each defect in one list, and "See all" opens the same defects', () => {
    const groups = groupByDue(toFaults(active))
    expect(groups.flatMap((g) => g.list)).toHaveLength(active.length)
    for (const g of groups) {
      const params = Object.fromEntries(new URLSearchParams(g.to.split('?')[1]))
      expect(queryDefects(params).map((d) => d.id).sort()).toEqual(g.list.map((d) => d.id).sort())
    }
  })

  it('splits on today and on day 7', () => {
    const due = (id, day) => make(id, -1, null, { dueDate: dateAt(day) })
    const groups = groupByDue(toFaults([due(1, -1), due(2, 0), due(3, 7), due(4, 8)]))
    expect(groups.map((g) => g.list.map((f) => f.id))).toEqual([[1], [2, 3], [4]])
  })

  it('opens the X-ray on the tapped defect', async () => {
    serveDemoData()
    renderAt('/overview')
    await userEvent.click(await screen.findByRole('link', { name: /Machine brake.*Blk 208 Lift B/ }))
    expect(await screen.findByRole('heading', { name: 'Machine brake: broken again after 1 repair' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^1\s*Machine brake/ })).toHaveAttribute('aria-expanded', 'true')
    // Back returns to the Overview, even after looking at another lift
    await userEvent.click(within(await lifts()).getAllByRole('button')[0])
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })

  it('leaves the rest of the Overview working when it cannot load', async () => {
    api.get.mockImplementation((url) => (url === '/overview' ? ok(overview()) : Promise.reject(new Error('fail'))))
    renderAt('/overview')
    expect(await screen.findByRole('button', { name: /Apex Lifts/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Fix first' })).not.toBeInTheDocument()
  })
})
