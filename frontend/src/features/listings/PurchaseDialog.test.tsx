import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import PurchaseDialog from './PurchaseDialog'

const listing = {
  id: 1,
  title: 'Demo book',
  price: '$12',
  category: ['Textbooks'],
  condition: 'New',
  image: '',
  seller: 'Alex',
  sellerId: 'seller',
}
const props = {
  listing,
  balance: 500,
  busy: false,
  error: null,
  onConfirm: vi.fn(),
  onClose: vi.fn(),
  onRetryMode: vi.fn(),
}

it('explains pay-at-pickup checkout without displaying wallet deductions', () => {
  render(<PurchaseDialog {...props} fakeMoneyEnabled={false} />)
  expect(screen.getByText(/pay in person/i)).toBeInTheDocument()
  expect(screen.queryByText(/Current balance/)).not.toBeInTheDocument()
  expect(screen.queryByText(/Balance after purchase/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm purchase' })).toBeEnabled()
})

it('shows demo wallet terms when demo money is enabled', () => {
  render(<PurchaseDialog {...props} fakeMoneyEnabled />)
  expect(screen.getByText('$500.00')).toBeInTheDocument()
  expect(screen.getByText('$488.00')).toBeInTheDocument()
  expect(screen.queryByText(/pay in person/i)).not.toBeInTheDocument()
})

it.each([undefined, null])('prevents confirming unknown payment terms (%s)', (fakeMoneyEnabled) => {
  render(<PurchaseDialog {...props} fakeMoneyEnabled={fakeMoneyEnabled} />)
  expect(screen.getByRole('button', { name: 'Confirm purchase' })).toBeDisabled()
  expect(screen.queryByText('$488.00')).not.toBeInTheDocument()
  expect(screen.queryByText('DEMO MONEY TRANSACTION')).not.toBeInTheDocument()
})

it('shows one settings failure with a retry instead of duplicate error cards', () => {
  render(<PurchaseDialog {...props} fakeMoneyEnabled={null} error="Settings permission denied" />)
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getByRole('alert')).toHaveTextContent('Settings permission denied')
})

it('supports retry after settings fail and explains changed terms', () => {
  const retry = vi.fn()
  const { rerender } = render(
    <PurchaseDialog {...props} fakeMoneyEnabled={null} onRetryMode={retry} />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Retry checkout settings' }))
  expect(retry).toHaveBeenCalledOnce()
  rerender(
    <PurchaseDialog
      {...props}
      fakeMoneyEnabled={false}
      paymentNotice="Payment mode changed. Confirm again."
    />,
  )
  expect(screen.getByRole('status')).toHaveTextContent('Payment mode changed')
})
