import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { query } from '../../test/client'
import { useMarketplaceAccount } from './useMarketplaceAccount'
import type { Listing } from './listing'

const { client } = vi.hoisted(() => ({ client: { from: vi.fn(), rpc: vi.fn() } }))
vi.mock('../../lib/supabase', () => ({ supabase: client }))
const reload = vi.fn()
const listing: Listing = {
  id: 1,
  sellerId: 'seller',
  title: 'Book',
  category: ['Textbooks'],
  condition: 'New',
  price: '$12',
  image: '',
  seller: 'Alex',
}
const rows: Record<string, unknown> = {
  listing_favorites: [{ listing_id: 7 }],
  purchases: [
    { id: 2, title: 'Older book', amount: 5, purchased_at: '2026-01-01', status: 'Completed' },
    {
      id: 3,
      title: 'Recent book',
      seller_name: 'Sam',
      amount: 6,
      purchased_at: '2026-02-01',
      status: 'Completed',
    },
  ],
  fake_wallets: { balance: 500 },
  marketplace_settings: { fake_money_enabled: true },
  marketplace_transactions: [{ id: 8, listing_id: 1, seller_id: 'seller', amount: 12 }],
  seller_ratings: [
    { seller_id: 'seller', rating: 3 },
    { seller_id: 'seller', rating: 5 },
  ],
}
beforeEach(() => {
  vi.resetAllMocks()
  client.from.mockImplementation((table: string) => query({ data: rows[table], error: null }))
  client.rpc.mockResolvedValue({ data: null, error: null })
})

it('restores saved items, sorted history, wallet, pending purchases and averaged ratings', async () => {
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [listing], reload))
  await waitFor(() => expect(result.current.walletBalance).toBe(500))
  expect(result.current.favorites).toEqual([7])
  expect(result.current.purchases.map((purchase) => purchase.title)).toEqual([
    'Recent book',
    'Older book',
  ])
  expect(result.current.purchases[1].seller).toBe('RPI student')
  expect(result.current.ratings.seller).toEqual({ average: 4, count: 2 })
  expect(result.current.pendingTransactions[0]).toMatchObject({
    title: 'Book',
    seller: 'Alex',
    amount: '$12',
  })
})

it.each([
  [null, null],
  [{ balance: 0 }, 0],
])('does not substitute a wallet balance when the wallet response is %j', async (data, balance) => {
  client.from.mockImplementation((table: string) =>
    query({ data: table === 'fake_wallets' ? data : rows[table], error: null }),
  )
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [listing], reload))
  await waitFor(() => expect(result.current.purchases).toHaveLength(2))
  expect(result.current.walletBalance).toBe(balance)
})

it('requires a signed-in buyer and refuses owner or unavailable purchases', async () => {
  const { result, rerender } = renderHook(
    ({ id }) => useMarketplaceAccount(id, [listing], reload),
    { initialProps: { id: null as string | null } },
  )
  expect(client.from).not.toHaveBeenCalled()
  await act(async () => {
    await result.current.toggleFavorite(1)
    await result.current.purchase(listing)
  })
  expect(result.current.error).toMatch(/sign in/)
  expect(client.rpc).not.toHaveBeenCalled()
  rerender({ id: 'seller' })
  await act(async () => {
    await result.current.purchase(listing)
    await result.current.purchase({ ...listing, sellerId: 'other', status: 'reserved' })
  })
  expect(client.rpc).not.toHaveBeenCalled()
})

it('rolls back a failed favorite save and ignores duplicate saves until it settles', async () => {
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [], reload))
  await waitFor(() => expect(result.current.walletBalance).toBe(500))
  let finish!: (value: unknown) => void
  const insert = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  client.from.mockReturnValue({ insert })
  act(() => {
    void result.current.toggleFavorite(1)
    void result.current.toggleFavorite(1)
  })
  expect(result.current.favorites).toContain(1)
  expect(insert).toHaveBeenCalledTimes(1)
  await act(async () => finish({ error: { message: 'Denied' } }))
  expect(result.current.favorites).toEqual([7])
  expect(result.current.error).toMatch(/Save failed/)
})

it('locks a purchase while pending, exposes failures and allows retry', async () => {
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [listing], reload))
  await waitFor(() => expect(result.current.walletBalance).toBe(500))
  let finish!: (value: unknown) => void
  client.rpc.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  act(() => {
    void result.current.purchase(listing)
    void result.current.purchase(listing)
  })
  expect(result.current.busy).toBe(true)
  expect(client.rpc).toHaveBeenCalledTimes(1)
  await act(async () => finish({ error: { message: 'Already reserved' } }))
  expect(result.current.error).toBe('Already reserved')
  expect(result.current.busy).toBe(false)
  expect(reload).not.toHaveBeenCalled()
  await act(async () => {
    await result.current.purchase(listing)
  })
  expect(reload).toHaveBeenCalledTimes(1)
  expect(result.current.notice).toMatch(/Purchase started/)
})

it('ignores a purchase response after sign-out and ignores late reads from the old account', async () => {
  const { result, rerender } = renderHook(({ id }) => useMarketplaceAccount(id, [], reload), {
    initialProps: { id: 'buyer' as string | null },
  })
  await waitFor(() => expect(result.current.walletBalance).toBe(500))
  let finish!: (value: unknown) => void
  client.rpc.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  act(() => {
    void result.current.purchase(listing)
  })
  rerender({ id: null })
  await act(async () => finish({ data: {}, error: null }))
  expect(result.current.notice).toBe('')
  expect(result.current.favorites).toEqual([])
  expect(reload).not.toHaveBeenCalled()
  const delayed = query(null)
  delayed.eq.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  client.from.mockImplementation((table: string) =>
    table === 'listing_favorites' && !delayed.eq.mock.calls.length
      ? delayed
      : query({ data: rows[table], error: null }),
  )
  rerender({ id: 'old' })
  rerender({ id: 'new' })
  await waitFor(() => expect(result.current.walletBalance).toBe(500))
  await act(async () => finish({ data: [{ listing_id: 99 }], error: null }))
  expect(result.current.favorites).toEqual([7])
})

it('reports rejected account reads and thrown transaction failures', async () => {
  client.from.mockImplementation((table: string) => {
    if (table === 'listing_favorites') throw new Error('offline')
    return query({ data: rows[table], error: null })
  })
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [], reload))
  expect(result.current.error).toMatch(/Unable to load/)
  await waitFor(() => expect(result.current.fakeMoneyEnabled).toBe(true))
  client.rpc.mockRejectedValueOnce(new Error('offline'))
  await act(async () => {
    await result.current.purchase(listing)
  })
  expect(result.current.error).toMatch(/Transaction failed/)
  expect(result.current.busy).toBe(false)
})
