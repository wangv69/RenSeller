import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { query } from '../../test/client'
import { useListings } from './useListings'

const { client } = vi.hoisted(() => ({
  client: { from: vi.fn(), storage: { from: vi.fn() } },
}))
vi.mock('../../lib/supabase', () => ({ supabase: client }))

function row(id: number, sellerId: string, name = `Item ${id}`) {
  return {
    id,
    name,
    price: 10,
    category: ['Textbooks'],
    condition: 'Good condition',
    image_path: null,
    seller_id: sellerId,
    course_code: null,
    status: 'active',
    sold_at: null,
    moderation_status: 'approved',
  }
}

const members = [
  { id: 'me', full_name: 'Vincent Wang' },
  { id: 'alex', full_name: 'Alex Lin' },
]

// The hook reads public listings first, then the signed-in student's own listings.
function mockDatabase({
  publicRows,
  ownRows,
  directory = query({ data: members, error: null }),
}: {
  publicRows: unknown[]
  ownRows: unknown[]
  directory?: ReturnType<typeof query>
}) {
  const listingQueries = [
    query({ data: publicRows, error: null }),
    query({ data: ownRows, error: null }),
  ]
  client.from.mockImplementation((table: string) =>
    table === 'messaging_members' ? directory : listingQueries.shift(),
  )
}

beforeEach(() => {
  vi.resetAllMocks()
})

it("names the signed-in student's own listings instead of calling them RPI student", async () => {
  mockDatabase({
    publicRows: [row(19, 'alex'), row(15, 'me')],
    ownRows: [row(15, 'me')],
  })
  const { result } = renderHook(() => useListings('me'))
  await waitFor(() => expect(result.current.listings).toHaveLength(2))
  const sellers = Object.fromEntries(result.current.listings.map((item) => [item.id, item.seller]))
  expect(sellers).toEqual({ 19: 'Alex Lin', 15: 'Vincent Wang' })
})

it("names the student's own listings that are not public yet", async () => {
  mockDatabase({ publicRows: [], ownRows: [{ ...row(20, 'me'), moderation_status: 'pending' }] })
  const { result } = renderHook(() => useListings('me'))
  await waitFor(() => expect(result.current.listings).toHaveLength(1))
  expect(result.current.listings[0].seller).toBe('Vincent Wang')
})

it('falls back to RPI student, and still shows the listings, when the directory fails', async () => {
  mockDatabase({
    publicRows: [row(15, 'me')],
    ownRows: [row(15, 'me')],
    directory: query({ data: null, error: { message: 'denied' } }),
  })
  const { result } = renderHook(() => useListings('me'))
  await waitFor(() => expect(result.current.listings).toHaveLength(1))
  expect(result.current.listings[0].seller).toBe('RPI student')
})
