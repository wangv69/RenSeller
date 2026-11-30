import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import FeedbackNotice from './FeedbackNotice'

it('announces errors with a clear title and preserves the detailed message', () => {
  render(
    <FeedbackNotice kind="error" title="Accounts unavailable">
      Please try again.
    </FeedbackNotice>,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Accounts unavailable')
  expect(screen.getByRole('alert')).toHaveTextContent('Please try again.')
})

it.each(['success', 'info'] as const)('announces %s feedback politely', (kind) => {
  render(<FeedbackNotice kind={kind}>Changes saved.</FeedbackNotice>)
  expect(screen.getByRole('status')).toHaveTextContent('Changes saved.')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('keeps a retry action accessible and supports a disabled action', () => {
  const retry = vi.fn()
  const { rerender } = render(
    <FeedbackNotice kind="error" compact action={{ label: 'Retry', onClick: retry }}>
      Unavailable.
    </FeedbackNotice>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalledTimes(1)
  rerender(
    <FeedbackNotice
      kind="error"
      compact
      action={{ label: 'Retry', onClick: retry, disabled: true }}
    >
      Unavailable.
    </FeedbackNotice>,
  )
  expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalledTimes(1)
})

it('allows an existing polite announcement contract without losing error styling', () => {
  render(
    <FeedbackNotice kind="error" role="status">
      Please sign in.
    </FeedbackNotice>,
  )
  expect(screen.getByRole('status')).toHaveTextContent('Please sign in.')
})
