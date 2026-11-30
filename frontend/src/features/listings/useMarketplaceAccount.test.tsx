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

it.each([true, false])(
  'passes the loaded payment mode to the installed purchase RPC (%s)',
  async (enabled) => {
    client.from.mockImplementation((table: string) =>
      query({
        data: table === 'marketplace_settings' ? { fake_money_enabled: enabled } : rows[table],
        error: null,
      }),
    )
    const { result } = renderHook(() => useMarketplaceAccount('buyer', [listing], reload))
    await waitFor(() => expect(result.current.walletBalance).toBe(500))
    await act(async () => {
      await result.current.purchase(listing)
    })
    expect(client.rpc).toHaveBeenCalledWith('start_purchase', {
      p_listing_id: 1,
      p_fake_money_enabled: enabled,
    })
  },
)

it.each([null, {}, { fake_money_enabled: 'true' }])(
  'blocks checkout when payment settings are missing or invalid (%j)',
  async (data) => {
    client.from.mockImplementation((table: string) =>
      query({ data: table === 'marketplace_settings' ? data : rows[table], error: null }),
    )
    const { result } = renderHook(() => useMarketplaceAccount('buyer', [listing], reload))
    await waitFor(() => expect(result.current.walletBalance).toBe(500))
    await act(async () => {
      await result.current.purchase(listing)
    })
    expect(client.rpc).not.toHaveBeenCalled()
    expect(result.current.error).toMatch(/checkout settings/i)
  },
)

it('blocks purchases while settings load and ignores them after sign-out', async () => {
  let finish!: (value: unknown) => void
  const settings = query(null)
  settings.maybeSingle.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  client.from.mockImplementation((table: string) =>
    table === 'marketplace_settings' ? settings : query({ data: rows[table], error: null }),
  )
  const { result, rerender } = renderHook(
    ({ id }) => useMarketplaceAccount(id, [listing], reload),
    { initialProps: { id: 'buyer' as string | null } },
  )
  await act(async () => {
    await result.current.purchase(listing)
  })
  expect(client.rpc).not.toHaveBeenCalled()
  rerender({ id: null })
  await act(async () => finish({ data: { fake_money_enabled: true }, error: null }))
  expect(result.current.fakeMoneyEnabled).toBeUndefined()
  expect(result.current.walletBalance).toBe(0)
})

it('reloads a changed payment mode and requires another confirmation', async () => {
  let enabled = true
  client.from.mockImplementation((table: string) =>
    query({
      data: table === 'marketplace_settings' ? { fake_money_enabled: enabled } : rows[table],
      error: null,
    }),
  )
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [listing], reload))
  await waitFor(() => expect(result.current.walletBalance).toBe(500))
  enabled = false
  client.rpc.mockResolvedValueOnce({
    data: null,
    error: {
      code: 'PT409',
      message: 'Payment mode changed. Review the updated terms and confirm again.',
    },
  })
  await act(async () => {
    expect(await result.current.purchase(listing)).toBe(false)
  })
  await waitFor(() => expect(result.current.fakeMoneyEnabled).toBe(false))
  expect(client.rpc).toHaveBeenCalledTimes(1)
  expect(result.current.paymentNotice).toMatch(/confirm again/i)
  await act(async () => {
    await result.current.purchase(listing)
  })
  expect(client.rpc).toHaveBeenLastCalledWith('start_purchase', {
    p_listing_id: 1,
    p_fake_money_enabled: false,
  })
})

it('does not claim a wallet refund when canceling a pay-at-pickup transaction', async () => {
  client.from.mockImplementation((table: string) =>
    query({
      data:
        table === 'marketplace_transactions'
          ? [{ id: 8, listing_id: 1, seller_id: 'seller', amount: 12, fake_money_used: false }]
          : rows[table],
      error: null,
    }),
  )
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [listing], reload))
  await waitFor(() => expect(result.current.walletBalance).toBe(500))
  await act(async () => {
    await result.current.cancelPurchase('8')
  })
  expect(result.current.notice).toMatch(/no demo funds/i)
  expect(result.current.notice).not.toMatch(/refunded/i)
})

it('recovers from a settings read failure through an explicit retry', async () => {
  let failed = true
  client.from.mockImplementation((table: string) =>
    query(
      table === 'marketplace_settings'
        ? {
            data: failed ? null : { fake_money_enabled: true },
            error: failed ? { message: 'Settings unavailable' } : null,
          }
        : { data: rows[table], error: null },
    ),
  )
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [listing], reload))
  await waitFor(() => expect(result.current.fakeMoneyEnabled).toBeNull())
  await act(async () => {
    await result.current.purchase(listing)
  })
  expect(client.rpc).not.toHaveBeenCalled()
  failed = false
  act(() => result.current.refreshCheckout())
  await waitFor(() => expect(result.current.fakeMoneyEnabled).toBe(true))
  await act(async () => {
    await result.current.purchase(listing)
  })
  expect(client.rpc).toHaveBeenCalledWith('start_purchase', {
    p_listing_id: 1,
    p_fake_money_enabled: true,
  })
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
  client.from.mockReturnValueOnce(delayed)
  rerender({ id: 'old' })
  rerender({ id: 'new' })
  await waitFor(() => expect(result.current.walletBalance).toBe(500))
  await act(async () => finish({ data: [{ listing_id: 99 }], error: null }))
  expect(result.current.favorites).toEqual([7])
})

it('reports rejected account reads and thrown transaction failures', async () => {
  client.from.mockImplementationOnce(() => {
    throw new Error('offline')
  })
  const { result } = renderHook(() => useMarketplaceAccount('buyer', [], reload))
  expect(result.current.error).toMatch(/Unable to load/)
  act(() => result.current.refreshCheckout())
  await waitFor(() => expect(result.current.fakeMoneyEnabled).toBe(true))
  client.rpc.mockRejectedValueOnce(new Error('offline'))
  await act(async () => {
    await result.current.purchase(listing)
  })
  expect(result.current.error).toMatch(/Transaction failed/)
  expect(result.current.busy).toBe(false)
})
