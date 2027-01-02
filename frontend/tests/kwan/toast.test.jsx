import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toaster, clearToasts, toast } from '@/components/Toast'

// F06.4 Action feedback - the shared toast store and <Toaster />.
// Fake timers, so the auto-dismiss can be tested without waiting 5 real seconds.

beforeEach(() => jest.useFakeTimers())
afterEach(() => {
  act(() => clearToasts())
  jest.useRealTimers()
})

const region = () => screen.getByRole('region', { name: 'Notifications' })
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

describe('Toast', () => {
  it('shows a success message as a status, with its description', () => {
    render(<Toaster />)
    act(() => { toast.success('LIFT-0427 updated.', { description: 'Saved to the register' }) })
    const message = within(region()).getByRole('status')
    expect(message).toHaveTextContent('LIFT-0427 updated.')
    expect(message).toHaveTextContent('Saved to the register')
  })

  it('shows an error as an alert, so a screen reader announces it straight away', () => {
    render(<Toaster />)
    act(() => { toast.error('Export failed') })
    expect(within(region()).getByRole('alert')).toHaveTextContent('Export failed')
  })

  it('disappears by itself: a success after 5 seconds, an error after 8', () => {
    render(<Toaster />)
    act(() => {
      toast.success('Saved')
      toast.error('Failed')
    })
    act(() => { jest.advanceTimersByTime(4999) })
    expect(screen.getByText('Saved')).toBeInTheDocument()
    act(() => { jest.advanceTimersByTime(1) })
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    expect(screen.getByText('Failed')).toBeInTheDocument()
    act(() => { jest.advanceTimersByTime(3000) })
    expect(screen.queryByText('Failed')).not.toBeInTheDocument()
  })

  it('waits while the pointer is on it, then finishes the time it had left', () => {
    render(<Toaster />)
    act(() => { toast.success('Saved') })
    act(() => { jest.advanceTimersByTime(3000) })
    fireEvent.mouseEnter(screen.getByRole('status'))
    act(() => { jest.advanceTimersByTime(10000) })
    expect(screen.getByText('Saved')).toBeInTheDocument()

    fireEvent.mouseLeave(screen.getByRole('status'))
    act(() => { jest.advanceTimersByTime(1900) })
    expect(screen.getByText('Saved')).toBeInTheDocument()
    act(() => { jest.advanceTimersByTime(200) })
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('closes with the dismiss button', async () => {
    render(<Toaster />)
    act(() => { toast.info('Heads up') })
    await user().click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByText('Heads up')).not.toBeInTheDocument()
  })

  it('keeps at most three, dropping the oldest', () => {
    render(<Toaster />)
    act(() => ['One', 'Two', 'Three', 'Four'].forEach((title) => toast.success(title)))
    const titles = within(region()).getAllByRole('status').map((el) => el.querySelector('p').textContent)
    expect(titles).toEqual(['Two', 'Three', 'Four'])
  })

  it('shows the same message once when an action is repeated quickly', () => {
    render(<Toaster />)
    act(() => {
      toast.success('Saved')
      toast.success('Saved')
    })
    expect(within(region()).getAllByRole('status')).toHaveLength(1)
  })

  it('does nothing, and does not crash, when no Toaster is on the page', () => {
    expect(() => toast.success('Nobody listening')).not.toThrow()
  })

  it('drops leftover messages when the Toaster goes away', () => {
    const { unmount } = render(<Toaster />)
    act(() => { toast.success('Saved') })
    unmount()
    render(<Toaster />)
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })
})
