import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import App from '@/App'
import api from '@/api'
import { statusBreakdown } from '@/pages/overview/OverviewPage'
import { periodRange } from '@/pages/overview/period'
import { localIso } from '@/pages/defects/defectDisplay'
import { CONTRACTORS, DEFECTS, EMPTY_OVERVIEW, defectsCsv, isOverdue, overview, queryDefects } from '@/prototype/mockData'
// Links each demo defect to the inspection and checklist item that found it
import '@/prototype/inspectionRecords'

// The pages call the shared Axios instance; answer from the prototype data with no delay.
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

function loginAsAdmin() {
  const payload = btoa(JSON.stringify({ sub: 1, name: 'Aisha Rahman', email: 'admin@demo.ems', role: 'admin', contractorId: null }))
  localStorage.setItem('app_token', `x.${payload}.x`)
}

function renderAt(path) {
  loginAsAdmin()
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  )
}

// What Axios throws when there is no connection (no response at all).
const offlineError = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })
const goOffline = () => api.get.mockImplementation(() => Promise.reject(offlineError()))

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  jest.resetAllMocks()
})

describe('Offline mode', () => {
  it('keeps showing the last overview counts with an offline banner', async () => {
    serveDemoData()
    const first = renderAt('/overview')
    await screen.findByRole('link', { name: /Overdue/ })
    first.unmount()

    goOffline()
    renderAt('/overview')
    expect(await screen.findByText('You’re offline')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Overdue/ })).toHaveTextContent(String(overview().overdue))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows an offline state (not an error) when nothing was saved, and loads on retry', async () => {
    goOffline()
    renderAt('/defects')
    expect(await screen.findByText(/hasn’t been opened online yet/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    serveDemoData()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(`${DEFECTS.length} defects`)).toBeInTheDocument()
  })

  it('shows the saved defect list offline with Export turned off', async () => {
    serveDemoData()
    const first = renderAt('/defects')
    await screen.findByText(`${DEFECTS.length} defects`)
    first.unmount()

    goOffline()
    renderAt('/defects')
    expect(await screen.findByText('You’re offline')).toBeInTheDocument()
    expect(screen.getByText(`${DEFECTS.length} defects`)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  })

  it('refreshes by itself when the connection comes back', async () => {
    goOffline()
    renderAt('/overview')
    await screen.findByText('You’re offline')
    serveDemoData()
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(await screen.findByRole('link', { name: /Overdue/ })).toBeInTheDocument()
    expect(screen.queryByText('You’re offline')).not.toBeInTheDocument()
  })
})

describe('Overview period', () => {
  // Raised years ago and still open, so only "All time" includes it
  const OLD = { ...DEFECTS[0], id: 900, code: 'DEF-000900', status: 'open', createdAt: '2020-01-01', dueDate: '2020-01-15' }
  beforeEach(() => { DEFECTS.push(OLD) })
  afterEach(() => { DEFECTS.splice(DEFECTS.indexOf(OLD), 1) })

  it('counts an old overdue defect by default, whatever the date today', async () => {
    serveDemoData()
    renderAt('/overview')
    expect(await screen.findByRole('link', { name: /^Overdue/ })).toHaveTextContent(String(queryDefects({ overdue: 'true' }).length))
    expect(api.get).toHaveBeenCalledWith('/overview', { params: {} })
  })

  it('opens a list with the same number of defects as the count', async () => {
    serveDemoData()
    renderAt('/overview')
    await userEvent.selectOptions(await screen.findByLabelText('Period'), 'week')
    const { from } = periodRange('week')
    const { open } = overview({ from })
    expect(open).toBeLessThan(overview().open)

    const tile = await screen.findByRole('link', { name: /^Open defects/ })
    expect(tile).toHaveTextContent(String(open))
    expect(tile).toHaveAttribute('href', `/defects?status=active&raisedFrom=${from}`)
    expect(screen.getByRole('link', { name: /^Inspections.*History/ })).toHaveAttribute('href', `/inspections?from=${from}`)

    await userEvent.click(tile)
    expect(await screen.findByText(`${open} defects match your filters`)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Remove filter: Raised since/ }))
    expect(await screen.findByText(`${overview().open} defects match your filters`)).toBeInTheDocument()
  })

  it('works out the first day of each period', () => {
    const now = new Date(2027, 0, 2, 9)
    expect(periodRange('month', now)).toEqual({ from: '2027-01-01' })
    expect(periodRange('week', now)).toEqual({ from: '2026-12-26' })
    expect(periodRange('30d', now)).toEqual({ from: '2026-12-03' })
    expect(periodRange('all', now)).toEqual({})
  })
})

describe('Back button', () => {
  it('returns from Defects to the Overview count that opened it', async () => {
    serveDemoData()
    renderAt('/overview')
    await userEvent.click(await screen.findByRole('link', { name: /Overdue/ }))
    await screen.findByRole('heading', { name: 'Defects' })
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })

  it('goes to Overview when Defects was opened directly', async () => {
    serveDemoData()
    renderAt('/defects')
    await userEvent.click(await screen.findByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })
})

describe('Overview', () => {
  it('shows the counts and the by-contractor table', async () => {
    serveDemoData()
    renderAt('/overview')
    const counts = overview()
    const overdueTile = await screen.findByRole('link', { name: /Overdue/ })
    expect(overdueTile).toHaveTextContent(String(counts.overdue))
    expect(overdueTile).toHaveAttribute('href', '/defects?overdue=true')
    expect(screen.getByRole('button', { name: /Apex Lifts/ })).toBeInTheDocument()
  })

  it('opens the Defects page filtered to overdue when the Overdue count is clicked', async () => {
    serveDemoData()
    renderAt('/overview')
    await userEvent.click(await screen.findByRole('link', { name: /Overdue/ }))
    expect(await screen.findByRole('heading', { name: 'Defects' })).toBeInTheDocument()
    const overdueCount = DEFECTS.filter((d) => isOverdue(d)).length
    expect(await screen.findByText(`${overdueCount} defects match your filters`)).toBeInTheDocument()
    // Collapsed panel shows the active filter as a chip; opening it shows the toggle pressed
    expect(screen.getByRole('button', { name: 'Remove filter: Overdue only' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.getByRole('button', { name: 'Overdue only' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows an error with a working retry', async () => {
    api.get.mockRejectedValueOnce(new Error('Network Error'))
    renderAt('/overview')
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the overview')
    serveDemoData()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: /Overdue/ })).toBeInTheDocument()
  })

  it('shows an all-clear empty state when nothing is open', async () => {
    api.get.mockImplementation(() => ok(EMPTY_OVERVIEW()))
    renderAt('/overview')
    expect(await screen.findByText('All clear')).toBeInTheDocument()
  })
})

describe('Defects', () => {
  it('groups defects by contractor and links each to its detail page', async () => {
    serveDemoData()
    renderAt('/defects')
    const apex = await screen.findByRole('region', { name: 'Apex Lifts' })
    const apexCount = DEFECTS.filter((d) => d.contractorId === 1).length
    expect(within(apex).getAllByRole('link')).toHaveLength(apexCount)
    expect(within(apex).getByRole('link', { name: /DEF-000088/ })).toHaveAttribute('href', '/defects/88')
  })

  it('lists closed defects after the ones that need action', async () => {
    serveDemoData()
    renderAt('/defects')
    const apex = await screen.findByRole('region', { name: 'Apex Lifts' })
    const closed = within(apex).getAllByRole('link').map((a) => /Closed/.test(a.textContent))
    expect(closed).toContain(true)
    expect(closed).toEqual([...closed].sort((a, b) => a - b))
  })

  it('filters by severity from the dropdown', async () => {
    serveDemoData()
    renderAt('/defects')
    await screen.findByRole('region', { name: 'Apex Lifts' })
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    await userEvent.selectOptions(screen.getByLabelText('Severity'), 'critical')
    const critical = DEFECTS.filter((d) => d.severity === 'critical').length
    expect(await screen.findByText(`${critical} defects match your filters`)).toBeInTheDocument()
  })

  it('shows a no-match state that clears the filters', async () => {
    serveDemoData()
    renderAt('/defects?contractorId=4&status=pending_verification')
    expect(await screen.findByText('No defects match these filters')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText(`${DEFECTS.length} defects`)).toBeInTheDocument()
  })

  it('shows an empty state when there are no defects at all', async () => {
    api.get.mockImplementation(() => ok([]))
    renderAt('/defects')
    expect(await screen.findByText('No defects yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  })

  it('shows an error state when the list fails to load', async () => {
    api.get.mockImplementation((url) => (url === '/defects' ? Promise.reject(new Error('fail')) : ok(CONTRACTORS)))
    renderAt('/defects')
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load defects')
  })
})

describe('prototype defect data', () => {
  it('filters "Not closed" and overdue the same way the backend rule does', () => {
    expect(queryDefects({ status: 'active' }).every((d) => d.status !== 'closed')).toBe(true)
    expect(queryDefects({ overdue: 'true' }).every((d) => d.status !== 'closed' && d.dueDate < localIso())).toBe(true)
  })

  it('keeps the overview counts consistent with the defect list', () => {
    const all = overview()
    expect(all.open).toBe(queryDefects({ status: 'active' }).length)
    expect(all.byContractor.reduce((n, c) => n + c.open, 0)).toBe(all.open)
  })
})

describe('Search', () => {
  it('narrows the list as you type and keeps the term in the URL', async () => {
    serveDemoData()
    renderAt('/defects')
    await screen.findByRole('region', { name: 'Apex Lifts' })
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search defects' }), 'DEF-000088')
    expect(await screen.findByText('1 defect match your search')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /DEF-000088/ })).toHaveAttribute('href', '/defects/88')
  })

  it('matches every word across lift, item and contractor', () => {
    const results = queryDefects({ q: 'apex door' })
    expect(results.length).toBeGreaterThan(0)
    expect(results.every((d) => d.contractorName === 'Apex Lifts' && /door/i.test(`${d.liftName} ${d.item}`))).toBe(true)
  })

  it('shows a no-results state with Clear search', async () => {
    serveDemoData()
    renderAt('/defects?q=zzzz')
    expect(await screen.findByText('No results for “zzzz”')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Clear search' }).at(-1))
    expect(await screen.findByText(`${DEFECTS.length} defects`)).toBeInTheDocument()
  })

  it('still searches the saved list when offline', async () => {
    serveDemoData()
    const first = renderAt('/defects')
    await screen.findByText(`${DEFECTS.length} defects`)
    first.unmount()

    goOffline()
    renderAt('/defects?q=DEF-000088')
    expect(await screen.findByText('You’re offline')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /DEF-000088/ })).toBeInTheDocument()
  })
})

describe('Overview summary', () => {
  it('names the contractor to chase first and lists the most overdue at the top', async () => {
    serveDemoData()
    renderAt('/overview')
    const counts = overview()
    const worst = [...counts.byContractor].sort((a, b) => b.overdue - a.overdue || b.open - a.open)[0]
    expect(await screen.findByText(new RegExp(`${worst.name} needs chasing first`))).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Companies' })
    expect(within(list).getAllByRole('button')[0]).toHaveTextContent(worst.name)
  })
})

describe('Company bars on the Overview', () => {
  it('scales each bar to the company with the most open defects, with the overdue part in red', async () => {
    const company = (contractorId, name, open, overdue) => ({ contractorId, name, open, overdue, byStatus: {} })
    const counts = { ...EMPTY_OVERVIEW(), open: 9, overdue: 2, byContractor: [company(1, 'Apex Lifts', 3, 2), company(2, 'Orion Lift Services', 6, 0), company(3, 'Summit Elevators', 0, 0)] }
    api.get.mockImplementation((url) => ok(url === '/overview' ? counts : []))
    renderAt('/overview')
    const row = async (name) => within(await screen.findByRole('button', { name: new RegExp(name) }))
    const apex = (await row('Apex Lifts')).getByTestId('open-bar')
    expect(apex).toHaveStyle({ width: '50%' })
    expect([...apex.children].map((s) => s.style.flexGrow)).toEqual(['2', '1'])
    expect((await row('Orion Lift Services')).getByTestId('open-bar').children).toHaveLength(1)
    expect((await row('Summit Elevators')).queryByTestId('open-bar')).not.toBeInTheDocument()
  })
})

describe('Overview headline', () => {
  it('names the company at the top of the list when two have the same number overdue', async () => {
    const company = (contractorId, name, open) => ({ contractorId, name, open, overdue: 2, byStatus: {} })
    const counts = { ...EMPTY_OVERVIEW(), open: 9, overdue: 4, byContractor: [company(1, 'Apex Lifts', 3), company(2, 'Orion Lift Services', 6)] }
    api.get.mockImplementation((url) => ok(url === '/overview' ? counts : []))
    renderAt('/overview')
    expect(await screen.findByText(/Orion Lift Services needs chasing first/)).toBeInTheDocument()
  })
})

describe('Profile menu', () => {
  it('keeps Sign out inside the menu and signs out from there', async () => {
    serveDemoData()
    renderAt('/overview')
    await screen.findByRole('link', { name: /Overdue/ })
    expect(screen.queryByRole('menuitem', { name: 'Sign out' })).not.toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Profile menu' })[0])
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(localStorage.getItem('app_token')).toBeNull()
  })
})

describe('Expandable filters', () => {
  it('starts collapsed and opens with the Filters button', async () => {
    serveDemoData()
    renderAt('/defects')
    await screen.findByRole('region', { name: 'Apex Lifts' })
    const toggle = screen.getByRole('button', { name: /^Filters/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Severity')).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Severity')).toBeInTheDocument()
  })

  it('shows active filters as chips with a count, and removes one from its chip', async () => {
    serveDemoData()
    renderAt('/defects?severity=critical&overdue=true')
    expect(await screen.findByRole('button', { name: /^Filters 2/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove filter: Critical' }))
    const overdue = DEFECTS.filter((d) => isOverdue(d)).length
    expect(await screen.findByText(`${overdue} defects match your filters`)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove filter: Critical' })).not.toBeInTheDocument()
  })

  it('Clear all removes the filters but keeps the search', async () => {
    serveDemoData()
    renderAt('/defects?q=door&overdue=true')
    await userEvent.click(await screen.findByRole('button', { name: 'Clear all' }))
    expect(screen.getByRole('searchbox', { name: 'Search defects' })).toHaveValue('door')
    expect(await screen.findByText(/match your search$/)).toBeInTheDocument()
  })
})

describe('Lift search and due-date filters (F02.8, F05.6)', () => {
  const dayIso = (offset) => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() + offset)
    return localIso(d)
  }

  it('gives every demo defect a lift id from the lift register', () => {
    expect(DEFECTS.every((d) => Number.isInteger(d.liftId))).toBe(true)
  })

  it('finds one lift\'s defects by typing its code in search (no lift dropdown)', async () => {
    serveDemoData()
    renderAt('/defects')
    await screen.findByRole('region', { name: 'Apex Lifts' })
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search defects' }), 'LIFT-0427')

    const expected = DEFECTS.filter((d) => d.liftCode === 'LIFT-0427')
    expect(await screen.findByText(`${expected.length} defects match your search`)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /DEF-/ }).every((a) => a.textContent.includes('LIFT-0427'))).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.queryByLabelText('Lift')).not.toBeInTheDocument()
  })

  it('narrows to defects due within the chosen dates, both ends included', async () => {
    serveDemoData()
    const from = dayIso(0)
    const to = dayIso(7)
    const expected = DEFECTS.filter((d) => d.dueDate >= from && d.dueDate <= to)
    expect(expected.length).toBeGreaterThan(0)
    expect(expected.length).toBeLessThan(DEFECTS.length)

    renderAt('/defects')
    await screen.findByRole('region', { name: 'Apex Lifts' })
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.change(screen.getByLabelText('Due from'), { target: { value: from } })
    fireEvent.change(screen.getByLabelText('Due to'), { target: { value: to } })

    expect(await screen.findByText(`${expected.length} defect${expected.length === 1 ? '' : 's'} match your filters`)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Remove filter: Due from/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Remove filter: Due by/ })).toBeInTheDocument()
  })

  it('exports only the searched lift and the chosen date range', async () => {
    serveDemoData()
    URL.createObjectURL = jest.fn(() => 'blob:x')
    URL.revokeObjectURL = jest.fn()
    renderAt(`/defects?q=LIFT-0427&dueFrom=${dayIso(-30)}&dueTo=${dayIso(30)}`)
    await screen.findByText(/match your search and filters/)
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    expect(api.get).toHaveBeenCalledWith('/defects/export', expect.objectContaining({
      params: { dueFrom: dayIso(-30), dueTo: dayIso(30), q: 'LIFT-0427' },
    }))
  })

  it('names the file after the company when one is chosen', async () => {
    serveDemoData()
    URL.createObjectURL = jest.fn(() => 'blob:x')
    URL.revokeObjectURL = jest.fn()
    let filename
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { filename = this.download })
    renderAt('/defects?contractorId=1')
    await screen.findByRole('button', { name: 'Remove filter: Apex Lifts' })
    await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }))
    expect(filename).toBe(`elev8-defects-apex-lifts-${localIso()}.csv`)
    click.mockRestore()
  })

  it('warns when "Due from" is after "Due to"', async () => {
    serveDemoData()
    renderAt(`/defects?dueFrom=${dayIso(10)}&dueTo=${dayIso(1)}`)
    expect(await screen.findByText('No defects match these filters')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('“Due from” is after “Due to”')
  })

  it('applies the same rules in the prototype data (lift, inclusive dates, export)', () => {
    const due = DEFECTS[0].dueDate
    expect(queryDefects({ liftId: '1' }).every((d) => d.liftCode === 'LIFT-0427')).toBe(true)
    expect(queryDefects({ dueFrom: due, dueTo: due }).every((d) => d.dueDate === due)).toBe(true)
    expect(queryDefects({ dueFrom: due, dueTo: due }).map((d) => d.id)).toContain(DEFECTS[0].id)
    const csvRows = defectsCsv({ liftId: '1' }).split('\n').slice(1)
    expect(csvRows).toHaveLength(queryDefects({ liftId: '1' }).length)
  })
})

describe('Contractor overview by status (F08.3)', () => {
  it('keeps each company to one row, and shows its defects by status when tapped', async () => {
    serveDemoData()
    renderAt('/overview')
    const list = await screen.findByRole('region', { name: 'Companies' })
    const apex = overview().byContractor.find((c) => c.name === 'Apex Lifts')
    const row = await within(list).findByRole('button', { name: /Apex Lifts/ })
    expect(row).toHaveTextContent(`${apex.open} open`)
    expect(row).toHaveTextContent(`${apex.overdue} overdue`)
    expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(within(list).queryByRole('list', { name: 'Apex Lifts by status' })).not.toBeInTheDocument()

    await userEvent.click(row)
    const breakdown = within(list).getByRole('list', { name: 'Apex Lifts by status' })
    const toVerify = within(breakdown).getByRole('link', { name: /To verify/ })
    expect(toVerify).toHaveTextContent(String(apex.byStatus.pending_verification))
    expect(toVerify).toHaveAttribute('href', '/defects?contractorId=1&status=pending_verification')
    expect(within(list).getByRole('link', { name: /View their defects/ })).toHaveAttribute('href', '/defects?contractorId=1&status=active')

    await userEvent.click(row)
    expect(within(list).queryByRole('list', { name: 'Apex Lifts by status' })).not.toBeInTheDocument()
  })
})

describe('Where each defect came from', () => {
  it('shows the failed checklist item and the inspection on every defect row', async () => {
    serveDemoData()
    renderAt('/defects')
    const row = await screen.findByRole('link', { name: /DEF-000088/ })
    const d = DEFECTS.find((x) => x.id === 88)
    expect(row).toHaveTextContent('B7 Safety edge and sensor - functioning? · Lift car')
    expect(row).toHaveTextContent(`from ${d.inspectionCode}`)
  })

  it('finds defects by checklist code, and exports the checklist item and inspection', () => {
    // 30 and 38 are the earlier door sensor failures behind the repeat fault on LIFT-0427
    expect(queryDefects({ q: 'B7' }).map((d) => d.id).sort()).toEqual([30, 38, 49, 88])
    const [header, first] = defectsCsv({ q: 'DEF-000088' }).split('\n')
    expect(header).toContain('Checklist item,Inspection')
    expect(first).toContain('B7 Safety edge and sensor - functioning?')
  })
})
