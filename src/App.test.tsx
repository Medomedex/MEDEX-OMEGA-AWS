import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function navButton(name: string) {
  return screen.getAllByRole('button').find((button) =>
    button.closest('nav') !== null && button.textContent?.includes(name)
  ) as HTMLElement
}

describe('MEDEX OMEGA navigation and modules', () => {
  it('renders the dashboard and all navigation controls', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Engineering Dashboard' })).toBeInTheDocument()
    for (const name of [
      'Dashboard', 'AI Assistant', 'Math Engine', 'Calculator', 'Unit Validator',
      'Verification', 'Troubleshooting', 'Reports', 'Projects', 'AWS Amplify',
    ]) {
      expect(navButton(name)).toBeInTheDocument()
    }
  })

  it.each([
    ['AI Assistant', 'Engineering AI Assistant'],
    ['Math Engine', 'Mathematical Engine'],
    ['Calculator', 'Engineering Scientific Calculator'],
    ['Unit Validator', 'Unit Validator'],
    ['Verification', 'Result Verification'],
    ['Troubleshooting', 'Technical Troubleshooting'],
    ['Reports', 'Technical Report Generator'],
    ['Projects', 'Project Management'],
    ['AWS Amplify', 'AWS Amplify'],
  ])('opens %s and renders %s', (navName, heading) => {
    render(<App />)
    fireEvent.click(navButton(navName))
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
  })

  it('clearly identifies deterministic offline assistant mode', () => {
    render(<App />)
    fireEvent.click(navButton('AI Assistant'))
    expect(screen.getByText(/Offline deterministic mode/i)).toBeInTheDocument()
  })

  it('calculates a safe arithmetic expression', () => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    const expression = screen.getByRole('textbox', { name: 'EXPRESSION' })
    fireEvent.change(expression, { target: { value: '(2 + 3) * 4' } })
    fireEvent.click(screen.getByRole('button', { name: '=' }))
    expect(screen.getAllByText('20').length).toBeGreaterThan(0)
  })

  it('shows report input validation feedback without generating an invalid report', () => {
    render(<App />)
    fireEvent.click(navButton('Reports'))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate report' }))
    expect(screen.getByText('Report not generated')).toBeInTheDocument()
  })

  it('generates a report when title and summary are present', () => {
    render(<App />)
    fireEvent.click(navButton('Reports'))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Load Analysis' } })
    fireEvent.change(screen.getByLabelText('Executive summary'), { target: { value: 'Verified summary' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate report' }))
    expect(screen.getByRole('heading', { name: 'Load Analysis' })).toBeInTheDocument()
  })

  it('shows guest access instead of a fake authenticated profile', () => {
    render(<App />)
    expect(screen.getByText(/Guest access/i)).toBeInTheDocument()
  })

  it('opens user-friendly authentication dialog', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /Guest access/i }))
    expect(screen.getByRole('dialog', { name: 'MEDEX OMEGA access' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Judge guest' })).toBeInTheDocument()
  })

  it('shows UTC quota reset time and requires explicit confirmation for account deletion', async () => {
    let authenticated = false
    const user = { id: 'user-1', name: 'Ada Engineer', email: 'ada@example.com', kind: 'user' as const }
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/auth/login')) {
        authenticated = true
        return { ok: true, status: 200, json: async () => ({ user }) } as Response
      }
      if (url.endsWith('/api/auth/me')) {
        return { ok: true, status: 200, json: async () => ({ authenticated, user: authenticated ? user : null }) } as Response
      }
      if (url.endsWith('/api/usage')) {
        return { ok: true, status: 200, json: async () => ({ remaining: 4, resetAt: '2027-01-03T00:00:00.000Z' }) } as Response
      }
      if (url.endsWith('/api/auth/delete')) {
        authenticated = false
        return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: /Guest access/i }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Secure1234!' } })
    fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Sign in' }).at(-1)!)
    fireEvent.click(await screen.findByRole('button', { name: /Ada Engineer/ }))
    await screen.findByText(/resets .* UTC/)

    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    fireEvent.change(screen.getByLabelText('Confirm email'), { target: { value: user.email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Secure1234!' } })
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } })
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete account' }))

    await screen.findByRole('status')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/delete', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ email: user.email, password: 'Secure1234!', confirmation: 'DELETE' }),
    })))
    expect(screen.getByRole('status')).toHaveTextContent('Your account and active sessions have been deleted.')
  })

  it('renders the scientific calculator controls', () => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    expect(screen.getByRole('heading', { name: 'Engineering Scientific Calculator' })).toBeInTheDocument()
    for (const label of ['AC', 'sin', 'cos', 'π', 'MC', 'MR', 'MS']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${label}$`, 'i') }).length).toBeGreaterThan(0)
    }
  })

  it('uses the exact conventional main keypad order with every digit visible', () => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    const keypad = within(screen.getByRole('group', { name: 'Main calculator keypad' }))
    expect(keypad.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'AC', 'DEL', '±', '÷',
      '7', '8', '9', '×',
      '4', '5', '6', '−',
      '1', '2', '3', '+',
      '%', '0', '.', '=',
    ])
    fireEvent.click(keypad.getByRole('button', { name: 'AC' }))
    for (const digit of ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0']) {
      fireEvent.click(keypad.getByRole('button', { name: digit }))
    }
    expect(screen.getByRole('textbox', { name: 'EXPRESSION' })).toHaveValue('7894561230')
  })

  it('calculates keypad arithmetic and clears stale results for invalid expressions', () => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    const keypad = within(screen.getByRole('group', { name: 'Main calculator keypad' }))
    for (const key of ['AC', '2', '3', '0', '÷', '4', '6', '=']) {
      fireEvent.click(keypad.getByRole('button', { name: key }))
    }
    expect(screen.getByText('5', { selector: 'strong' })).toBeInTheDocument()
    const expression = screen.getByRole('textbox', { name: 'EXPRESSION' })
    fireEvent.change(expression, { target: { value: '1 / 0' } })
    expect(screen.getByText('—')).toBeInTheDocument()
    fireEvent.click(keypad.getByRole('button', { name: '=' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Division by zero')
  })

  it('keeps scientific controls separate and evaluates degree-mode trigonometry', () => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    expect(screen.getByRole('region', { name: 'Scientific functions and memory' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'RAD' }))
    const expression = screen.getByRole('textbox', { name: 'EXPRESSION' })
    fireEvent.change(expression, { target: { value: 'sin(30)' } })
    fireEvent.click(screen.getByRole('button', { name: '=' }))
    expect(screen.getByText('0.5', { selector: 'strong' })).toBeInTheDocument()
    for (const label of ['CE', '1/x', '|x|', 'MC', 'MR', 'M+', 'M-', 'MS', 'asin', 'acos', 'atan', 'log', 'ln', 'exp', 'π', 'e', '!']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).length).toBeGreaterThan(0)
    }
  })

  it('supports expression editing, CE, memory recall, and keyboard entry', () => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    const expression = screen.getByRole('textbox', { name: 'EXPRESSION' })
    fireEvent.change(expression, { target: { value: '12+34' } })
    fireEvent.click(screen.getByRole('button', { name: /CE/ }))
    expect(expression).toHaveValue('12+')
    fireEvent.change(expression, { target: { value: '42' } })
    fireEvent.click(screen.getByRole('button', { name: 'MS' }))
    fireEvent.change(expression, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'MR' }))
    expect(expression).toHaveValue('42')
    fireEvent.keyDown(expression, { key: 'Enter' })
    expect(screen.getByText('42', { selector: 'strong' })).toBeInTheDocument()
  })

  it.each([
    ['√', '81', '9'],
    ['∛', '27', '3'],
    ['1/x', '4', '0.25'],
    ['|x|', '-7', '7'],
    ['x²', '12', '144'],
    ['x³', '3', '27'],
    ['log', '100', '2'],
    ['ln', 'e', '1'],
  ])('applies scientific function %s accurately', (key, input, expected) => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    const expression = screen.getByRole('textbox', { name: 'EXPRESSION' })
    fireEvent.change(expression, { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: key }))
    fireEvent.click(screen.getByRole('button', { name: '=' }))
    expect(screen.getByText(expected, { selector: 'strong' })).toBeInTheDocument()
  })

  it('rejects invalid scientific domains without retaining a previous result', () => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    const expression = screen.getByRole('textbox', { name: 'EXPRESSION' })
    fireEvent.change(expression, { target: { value: '5!' } })
    fireEvent.click(screen.getByRole('button', { name: '=' }))
    expect(screen.getByText('120', { selector: 'strong' })).toBeInTheDocument()
    fireEvent.change(expression, { target: { value: 'ln(0)' } })
    expect(screen.getByText('—')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '=' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Domain error')
  })

  it('renders assistant Markdown as safe React content and clears successful sends', async () => {
    const requestBodies: string[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/api/ai')) requestBodies.push(String(init?.body ?? ''))
      const payload = url.includes('/api/ai')
        ? { answer: '**Verified**\n\n- item\n\n```text\nformula\n```\n<img src=x onerror=alert(1)>', mode: 'online', provider: 'amazon-bedrock', fallback: false, notice: 'Live response' }
        : { authenticated: false, user: null }
      return { ok: true, status: 200, json: async () => payload } as Response
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    fireEvent.click(navButton('AI Assistant'))
    fireEvent.change(screen.getByRole('combobox', { name: 'Operating mode' }), { target: { value: 'online' } })
    const input = screen.getByRole('textbox', { name: 'Message' })
    fireEvent.change(input, { target: { value: 'How are you?' } })
    fireEvent.click(screen.getByRole('button', { name: /Send/ }))
    expect(await screen.findByText('Verified')).toBeInTheDocument()
    expect(screen.getByText('item')).toBeInTheDocument()
    expect(screen.getByText('formula')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(input).toHaveValue('')
    expect(screen.getByText('Amazon Bedrock · live inference')).toBeInTheDocument()
    expect(requestBodies[0]).not.toContain('"math"')
  })

  it('does not send beam context for a greeting, even when attachment is enabled', async () => {
    const requestBodies: string[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/ai')) requestBodies.push(String(init?.body ?? ''))
      const payload = String(input).includes('/api/ai')
        ? { answer: 'Hello!', mode: 'offline', provider: 'offline-rules', fallback: false, notice: 'Offline deterministic' }
        : { authenticated: false, user: null }
      return { ok: true, status: 200, json: async () => payload } as Response
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    fireEvent.click(navButton('AI Assistant'))
    const attach = screen.getByRole('checkbox', { name: 'Attach beam verification' })
    expect(attach).not.toBeChecked()
    fireEvent.click(attach)
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Kako si?' } })
    fireEvent.click(screen.getByRole('button', { name: /Send/ }))
    expect(await screen.findByText('Hello!')).toBeInTheDocument()
    expect(requestBodies[0]).not.toContain('"math"')
  })
})
