import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import api from '@/api'
import { resetRegister } from '@/prototype/registerData'
import { failReads, renderAt, serveDemoData } from './helpers'

// F07.3: Admin > Audit tab, answered by the prototype audit log (prototype/registerData.js),
// which has the same shape and filters as GET /api/audit-events.

jest.mock('@/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }))

beforeEach(() => {
  resetRegister()
  serveDemoData()
})

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  jest.resetAllMocks()
})

const events = async () => within(await screen.findByRole('list', { name: 'Audit events' })).getAllByRole('listitem')
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }))

describe('Admin page - audit log', () => {
  it('lists every change, newest first, with who, their role, what, when and the note', async () => {
    renderAt('/admin?tab=audit')
    const rows = await events()
    expect(rows).toHaveLength(8)
    expect(rows[0]).toHaveTextContent('Priya Nair (Contractor) moved DEF-000066 on LIFT-0640 from In progress to Pending verification')
    expect(rows[0]).toHaveTextContent('Replaced the car top netting.')
    expect(rows[0].querySelector('time')).toHaveAttribute('dateTime')
    expect(rows[7]).toHaveTextContent('Aisha Rahman (Admin) added contractor Meridian Vertical')
    expect(screen.getByText('8 events')).toBeInTheDocument()
  })

  it('links a defect event to the defect and a lift event to the lift', async () => {
    renderAt('/admin?tab=audit')
    const rows = await events()
    expect(within(rows[0]).getByRole('link', { name: 'View' })).toHaveAttribute('href', '/defects/66')
    const liftRow = rows.find((r) => r.textContent.includes('updated lift LIFT-0764'))
    expect(within(liftRow).getByRole('link', { name: 'View' })).toHaveAttribute('href', '/admin?tab=lifts&q=LIFT-0764')
  })

  it('shows one kind of record at a time', async () => {
    renderAt('/admin?tab=audit')
    await events()
    await userEvent.selectOptions(screen.getByLabelText('Show'), 'User accounts')
    await screen.findByText('2 events')
    const rows = await events()
    expect(rows[0]).toHaveTextContent('deactivated the account weiling.goh@meridian.example')
    expect(rows[1]).toHaveTextContent('added the account darren.ong@demo.ems')
    expect(api.get).toHaveBeenLastCalledWith('/audit-events', { params: { recordType: 'user', page: 1, pageSize: 30 } })
  })

  it('searches by defect code, lift, person or name once typing pauses', async () => {
    renderAt('/admin?tab=audit')
    await events()
    await userEvent.type(screen.getByRole('searchbox', { name: /Search/ }), 'DEF-52')
    expect(await screen.findByText('1 event')).toBeInTheDocument()
    expect((await events())[0]).toHaveTextContent('Darren Ong (Inspector) raised DEF-000052 on LIFT-0855')

    await userEvent.clear(screen.getByRole('searchbox', { name: /Search/ }))
    await userEvent.type(screen.getByRole('searchbox', { name: /Search/ }), 'priya')
    expect(await screen.findByText('2 events')).toBeInTheDocument()
  })

  it('says when nothing matches, and clears the filters', async () => {
    renderAt('/admin?tab=audit')
    await events()
    await userEvent.type(screen.getByRole('searchbox', { name: /Search/ }), 'no such thing')
    expect(await screen.findByText('Nothing matches these filters')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('8 events')).toBeInTheDocument()
  })

  it('refuses a date range that ends before it starts, without asking the server', async () => {
    renderAt('/admin?tab=audit')
    await events()
    const calls = api.get.mock.calls.length
    await userEvent.type(screen.getByLabelText('From'), '2027-01-05')
    await userEvent.type(screen.getByLabelText('To'), '2027-01-01')
    expect(await screen.findByRole('alert')).toHaveTextContent('The end date is before the start date.')
    const auditCalls = api.get.mock.calls.slice(calls).filter(([url, cfg]) => url === '/audit-events' && cfg.params.to === '2027-01-01')
    expect(auditCalls).toHaveLength(0)
  })

  it('records a change made on the Lifts tab, with what changed', async () => {
    renderAt('/admin?q=LIFT-0428')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit LIFT-0428' }))
    await userEvent.clear(screen.getByLabelText(/^Street/))
    await userEvent.type(screen.getByLabelText(/^Street/), 'Hougang Ave 12')
    await userEvent.click(screen.getByRole('checkbox', { name: /Active/ }))
    await save()
    await screen.findByText('Inactive')

    await userEvent.click(screen.getByRole('tab', { name: 'Audit' }))
    const [newest] = await events()
    expect(newest).toHaveTextContent('Aisha Rahman (Admin) deactivated lift LIFT-0428')
    expect(newest).toHaveTextContent('Street: Hougang Ave 10 → Hougang Ave 12')
  })

  it('records a new account without its password', async () => {
    renderAt('/admin?tab=users')
    await userEvent.click(await screen.findByRole('button', { name: 'Add user' }))
    await userEvent.type(screen.getByLabelText(/^Name/), 'Nora Tech')
    await userEvent.type(screen.getByLabelText(/^Email/), 'nora@summit.example')
    await userEvent.selectOptions(screen.getByLabelText(/^Role/), 'Inspector')
    await save()
    const password = (await screen.findByText(/Elev8-\w{6}/)).textContent

    await userEvent.click(screen.getByRole('tab', { name: 'Audit' }))
    const [newest] = await events()
    expect(newest).toHaveTextContent('Aisha Rahman (Admin) added the account nora@summit.example')
    expect(newest).toHaveTextContent('Role: inspector')
    expect(newest).not.toHaveTextContent(password)
  })

  it('records a bulk import by file name', async () => {
    renderAt('/admin?tab=import')
    await userEvent.click(await screen.findByRole('button', { name: 'File with problems' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Import 3 lifts' }))
    await screen.findByText('Import finished')

    await userEvent.click(screen.getByRole('tab', { name: 'Audit' }))
    const [newest] = await events()
    expect(newest).toHaveTextContent('Aisha Rahman (Admin) imported lifts from lifts-with-problems.csv')
    expect(newest).toHaveTextContent('Added 3 lifts: LIFT-2001, LIFT-2002, LIFT-2005. 4 rows skipped.')
  })

  it('shows more a page at a time', async () => {
    const page = (n, count) => Array.from({ length: count }, (_, i) => ({
      id: n * 100 + i, at: '2027-01-02T02:15:00Z', action: 'created', recordType: 'lift', recordId: i, recordLabel: `LIFT-${1000 + n * 100 + i}`,
      liftCode: null, actor: { id: 3, name: 'Aisha Rahman', role: 'admin' }, fromStatus: null, toStatus: null, note: null,
    }))
    api.get.mockImplementation((url, config) => {
      if (url !== '/audit-events') return Promise.resolve({ data: { success: true, data: [] } })
      const p = config.params.page
      return Promise.resolve({ data: { success: true, data: { items: page(p, p === 1 ? 30 : 5), total: 35, page: p, pageSize: 30 } } })
    })
    renderAt('/admin?tab=audit')
    expect(await screen.findByText('30 of 35 events')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await screen.findByText('35 events')).toBeInTheDocument()
    expect(await events()).toHaveLength(35)
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('ignores a slow answer for filters that have since changed', async () => {
    const waiting = []
    api.get.mockImplementation((url, config) => {
      if (url !== '/audit-events') return Promise.resolve({ data: { success: true, data: [] } })
      return new Promise((resolve) => waiting.push({ params: config.params, resolve }))
    })
    const reply = (label) => ({
      data: { success: true, data: { total: 1, page: 1, pageSize: 30, items: [{ id: 1, at: '2027-01-02T02:15:00Z', action: 'created', recordType: 'lift', recordId: 1, recordLabel: label, liftCode: null, actor: null, fromStatus: null, toStatus: null, note: null }] } },
    })

    renderAt('/admin?tab=audit')
    await screen.findByLabelText('Show')
    await userEvent.selectOptions(screen.getByLabelText('Show'), 'Lifts')
    const [first, second] = waiting
    expect(second.params.recordType).toBe('lift')

    await act(async () => second.resolve(reply('LIFT-NEW')))
    await act(async () => first.resolve(reply('LIFT-OLD'))) // the first request answers last
    expect(await screen.findByText(/LIFT-NEW/)).toBeInTheDocument()
    expect(screen.queryByText(/LIFT-OLD/)).not.toBeInTheDocument()
  })

  it('shows an error with a retry, and an offline state', async () => {
    failReads('error')
    renderAt('/admin?tab=audit')
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the audit log')
    serveDemoData()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await events()).toHaveLength(8)

    failReads('offline')
    await userEvent.selectOptions(screen.getByLabelText('Show'), 'Lifts')
    expect(await screen.findByText('You’re offline')).toBeInTheDocument()
    expect(screen.getByText('The audit log isn’t saved on this device. It loads as soon as you reconnect.')).toBeInTheDocument()
  })

  it('is empty in the Empty demo scenario', async () => {
    serveDemoData({ empty: true })
    renderAt('/admin?tab=audit')
    expect(await screen.findByText('Nothing recorded yet')).toBeInTheDocument()
  })
})
