import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import AccountStanding from './AccountStanding'
import { query } from '../../test/client'
const { client } = vi.hoisted(() => ({ client: { rpc: vi.fn() } }))
vi.mock('../../lib/supabase', () => ({ supabase: client }))
beforeEach(() => {
  vi.resetAllMocks()
  client.rpc.mockReturnValue(query({ data: [{ strikes: 2, banned: false }], error: null }))
})
it('loads database standing without revealing report details', async () => {
  render(<AccountStanding targetId="seller" />)
  expect(screen.getByText('Loading account standing...')).toBeInTheDocument()
  expect(await screen.findByText('Account strikes: 2 / 3')).toBeInTheDocument()
  expect(client.rpc).toHaveBeenCalledWith('get_account_standing', { target_user_id: 'seller' })
})
it('shows a banned profile', async () => {
  client.rpc.mockReturnValue(query({ data: [{ strikes: 3, banned: true }], error: null }))
  render(<AccountStanding targetId="seller" />)
  expect(await screen.findByText('Account banned')).toBeInTheDocument()
})
it('shows errors without claiming a clean account and allows retry', async () => {
  client.rpc.mockReturnValueOnce(query({ data: null, error: { message: 'Unavailable' } }))
  render(<AccountStanding targetId="seller" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load account standing')
  fireEvent.click(screen.getByRole('button', { name: 'Retry account standing' }))
  expect(await screen.findByText('Account strikes: 2 / 3')).toBeInTheDocument()
})
it('aborts pending reads on unmount', () => {
  const request = query(null)
  request.abortSignal.mockReturnValue(new Promise(() => {}))
  client.rpc.mockReturnValue(request)
  const view = render(<AccountStanding targetId="seller" />)
  view.unmount()
  expect(request.abortSignal.mock.calls[0][0].aborted).toBe(true)
})
