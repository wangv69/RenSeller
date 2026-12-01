import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import ReportUserButton from './ReportUserButton'
import { query } from '../../test/client'

const { client } = vi.hoisted(() => ({ client: { rpc: vi.fn() } }))
vi.mock('../../lib/supabase', () => ({ supabase: client }))
beforeEach(() => {
  vi.resetAllMocks()
  client.rpc.mockReturnValue(query({ data: 7, error: null }))
})
function start(viewer: string | null = 'self', target = 'seller') {
  return render(<ReportUserButton userId={viewer} targetId={target} />)
}
function open(reason = ' Harassment at pickup ') {
  fireEvent.click(screen.getByRole('button', { name: 'Report user' }))
  fireEvent.change(screen.getByLabelText('Reason for report'), { target: { value: reason } })
}
it.each([null, 'seller'])('hides reporting for anonymous and self viewers (%s)', (viewer) => {
  start(viewer)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
it('requires a reason, confirms submission and does not claim to add a strike', async () => {
  start()
  open('  ')
  fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
  expect(screen.getByRole('alert')).toHaveTextContent('1 to 1000')
  expect(client.rpc).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Reason for report'), {
    target: { value: ' Harassment ' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Report submitted for admin review')
  expect(client.rpc).toHaveBeenCalledWith('report_user', {
    target_user_id: 'seller',
    reason: 'Harassment',
  })
})
it('cancels without submitting and rejects an overlong reason', () => {
  start()
  open('x'.repeat(1001))
  fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
  expect(screen.getByRole('alert')).toHaveTextContent('1 to 1000')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel report' }))
  expect(screen.queryByLabelText('Reason for report')).not.toBeInTheDocument()
  expect(client.rpc).not.toHaveBeenCalled()
})
it.each(['service', 'network'])(
  'retains the draft after a %s failure and retries',
  async (kind) => {
    client.rpc.mockImplementationOnce(() => {
      if (kind === 'network') throw new Error('Offline')
      return query({ data: null, error: { message: 'Already pending' } })
    })
    start()
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      kind === 'network' ? 'Offline' : 'Already pending',
    )
    expect(screen.getByLabelText('Reason for report')).toHaveValue(' Harassment at pickup ')
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Report submitted')
  },
)
it('prevents duplicate requests and aborts pending submission on unmount', async () => {
  const request = query(null)
  request.abortSignal.mockReturnValue(new Promise(() => {}))
  client.rpc.mockReturnValue(request)
  const view = start()
  open()
  fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
  expect(screen.getByRole('button', { name: 'Submitting report...' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cancel report' })).toBeDisabled()
  view.unmount()
  await waitFor(() => expect(request.abortSignal.mock.calls[0][0].aborted).toBe(true))
})
