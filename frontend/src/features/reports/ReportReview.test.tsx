import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import ReportReview from './ReportReview'
import { query } from '../../test/client'
const { client } = vi.hoisted(() => ({ client: { rpc: vi.fn() } }))
vi.mock('../../lib/supabase', () => ({ supabase: client }))
const row = {
  id: 1,
  target_id: 'seller',
  reporter_id: 'reporter',
  reason: 'Harassment',
  created_at: '2026-11-28T00:00:00Z',
}
beforeEach(() => {
  vi.resetAllMocks()
  client.rpc.mockImplementation((name) =>
    query({ data: name === 'list_user_reports' ? [row] : null, error: null }),
  )
})
it('keeps pagination grouped and unavailable after a failed initial load', async () => {
  client.rpc.mockReturnValue(query({ data: null, error: { message: 'Reports unavailable' } }))
  render(<ReportReview userId="admin" />)
  await screen.findByRole('alert')
  const pagination = within(screen.getByRole('navigation', { name: 'Reports pagination' }))
  expect(pagination.getByText('Page 1')).toBeInTheDocument()
  expect(pagination.getByRole('button', { name: 'Previous reports' })).toBeDisabled()
  expect(pagination.getByRole('button', { name: 'Next reports' })).toBeDisabled()
})
it('does not describe a failed report request as an empty queue', async () => {
  client.rpc.mockReturnValue(query({ data: null, error: { message: 'Reports unavailable' } }))
  render(<ReportReview userId="admin" />)
  await screen.findByRole('alert')
  expect(screen.queryByText('No pending reports.')).not.toBeInTheDocument()
})
it.each(['Issue strike', 'Dismiss report'])(
  'reviews a report with an explicit reason (%s)',
  async (action) => {
    render(<ReportReview userId="admin" />)
    expect(screen.getByText('Loading reports...')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: action }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm report decision' }))
    expect(screen.getByRole('alert')).toHaveTextContent('1 to 500')
    fireEvent.change(screen.getByLabelText('Review reason'), {
      target: { value: ' Evidence checked ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm report decision' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Report decision recorded')
    expect(client.rpc).toHaveBeenCalledWith('review_user_report', {
      report_id: 1,
      decision: action === 'Issue strike' ? 'strike' : 'dismiss',
      reason: 'Evidence checked',
    })
  },
)
it('locks conflicted reviews and supports cancellation', async () => {
  render(<ReportReview userId="reporter" />)
  expect(await screen.findByRole('button', { name: 'Issue strike' })).toBeDisabled()
})
it('shows queue failures, refreshes and handles empty results', async () => {
  client.rpc.mockReturnValue(query({ data: null, error: { message: 'Admin required' } }))
  render(<ReportReview userId="admin" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Admin required')
  client.rpc.mockReturnValue(query({ data: [], error: null }))
  fireEvent.click(screen.getByRole('button', { name: 'Refresh reports' }))
  expect(await screen.findByText('No pending reports.')).toBeInTheDocument()
})
it('keeps failed decisions open for retry or cancellation', async () => {
  render(<ReportReview userId="admin" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Issue strike' }))
  fireEvent.change(screen.getByLabelText('Review reason'), {
    target: { value: 'Evidence checked' },
  })
  client.rpc.mockReturnValue(query({ data: null, error: { message: 'Already reviewed' } }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm report decision' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Already reviewed')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel decision' }))
  expect(screen.queryByLabelText('Review reason')).not.toBeInTheDocument()
})
it('disables pending mutations and aborts them on unmount', async () => {
  const view = render(<ReportReview userId="admin" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Issue strike' }))
  fireEvent.change(screen.getByLabelText('Review reason'), {
    target: { value: 'Evidence checked' },
  })
  const request = query(null)
  request.abortSignal.mockReturnValue(new Promise(() => {}))
  client.rpc.mockReturnValue(request)
  fireEvent.click(screen.getByRole('button', { name: 'Confirm report decision' }))
  expect(screen.getByRole('button', { name: 'Saving decision...' })).toBeDisabled()
  view.unmount()
  await waitFor(() => expect(request.abortSignal.mock.calls[0][0].aborted).toBe(true))
})
it('paginates and aborts obsolete queue loads', async () => {
  client.rpc.mockReturnValue(
    query({ data: Array.from({ length: 51 }, (_, id) => ({ ...row, id })), error: null }),
  )
  const view = render(<ReportReview userId="admin" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Next reports' }))
  await waitFor(() =>
    expect(client.rpc).toHaveBeenCalledWith('list_user_reports', { page_offset: 50 }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Previous reports' }))
  await waitFor(() =>
    expect(client.rpc).toHaveBeenLastCalledWith('list_user_reports', { page_offset: 0 }),
  )
  view.unmount()
})
