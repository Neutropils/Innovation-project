import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import App from '@/App'
import api from '@/api'

// F07.4: after too many wrong passwords the API answers 429; the login page passes on its
// message (how long to wait) instead of a vague error.

jest.mock('@/api', () => ({ __esModule: true, default: { post: jest.fn() } }))

afterEach(() => {
  localStorage.clear()
  jest.resetAllMocks()
})

it('tells the person how long to wait after too many wrong passwords', async () => {
  api.post.mockRejectedValue({
    response: { status: 429, data: { success: false, code: 'TOO_MANY_ATTEMPTS', message: 'Too many failed sign-ins. Try again in 15 minutes.' } },
  })
  render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  )
  await userEvent.type(screen.getByLabelText('Email'), 'i@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'sixth-guess')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Too many failed sign-ins. Try again in 15 minutes.')
  expect(localStorage.getItem('app_token')).toBeNull()
})
