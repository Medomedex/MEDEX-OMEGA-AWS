import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App'

afterEach(cleanup)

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

  it('renders the scientific calculator controls', () => {
    render(<App />)
    fireEvent.click(navButton('Calculator'))
    expect(screen.getByRole('heading', { name: 'Engineering Scientific Calculator' })).toBeInTheDocument()
    for (const label of ['AC', 'sin', 'cos', 'π', 'MC', 'MR', 'MS']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${label}$`, 'i') }).length).toBeGreaterThan(0)
    }
  })
})
