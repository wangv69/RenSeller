import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import Pagination from './Pagination'

it('shows the current page and prevents going before the first page', () => {
  const previous = vi.fn()
  const next = vi.fn()
  render(<Pagination label="Reports" page={1} hasNext onPrevious={previous} onNext={next} />)
  const navigation = within(screen.getByRole('navigation', { name: 'Reports pagination' }))
  expect(navigation.getByText('Page 1')).toBeInTheDocument()
  fireEvent.click(navigation.getByRole('button', { name: 'Previous reports' }))
  expect(previous).not.toHaveBeenCalled()
  fireEvent.click(navigation.getByRole('button', { name: 'Next reports' }))
  expect(next).toHaveBeenCalledOnce()
})

it('allows returning from the last page and prevents advancing past it', () => {
  const previous = vi.fn()
  const next = vi.fn()
  render(
    <Pagination label="Accounts" page={2} hasNext={false} onPrevious={previous} onNext={next} />,
  )
  expect(screen.getByText('Page 2')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Previous accounts' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next accounts' }))
  expect(previous).toHaveBeenCalledOnce()
  expect(next).not.toHaveBeenCalled()
})

it('disables both controls while a request or mutation is pending', () => {
  const change = vi.fn()
  render(
    <Pagination label="Reports" page={2} hasNext disabled onPrevious={change} onNext={change} />,
  )
  for (const button of screen.getAllByRole('button')) {
    expect(button).toBeDisabled()
    fireEvent.click(button)
  }
  expect(change).not.toHaveBeenCalled()
})
