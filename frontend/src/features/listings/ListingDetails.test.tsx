import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import ListingDetails from './ListingDetails'
import { query } from '../../test/client'

const { client } = vi.hoisted(() => ({
  client: { from: vi.fn(), rpc: vi.fn(), storage: { from: vi.fn() } },
}))
vi.mock('../../lib/supabase', () => ({ supabase: client }))

const listing = {
  id: 7,
  sellerId: 'owner',
  title: 'My book',
  price: '$5',
  category: ['Textbooks'],
  image: 'book.png',
  condition: 'New',
  seller: 'Student',
}
const onDeleted = vi.fn()
const remove = vi.fn()
let deletion: ReturnType<typeof query>
const deleteRows = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  deletion = query({ data: [{ id: 7, image_path: 'owner/book.png' }], error: null })
  deleteRows.mockImplementation(() => deletion)
  client.from.mockReturnValue({ delete: deleteRows })
  client.storage.from.mockReturnValue({ remove })
  remove.mockResolvedValue({ error: null })
})

function details(
  currentUserId: string | null = 'owner',
  sellerId: string | null = listing.sellerId,
) {
  return render(
    <ListingDetails
      listing={{ ...listing, sellerId }}
      saved={false}
      canMessage={!!currentUserId}
      currentUserId={currentUserId}
      onDeleted={onDeleted}
      onClose={vi.fn()}
      onToggleFavorite={vi.fn()}
      onMessage={vi.fn()}
    />,
  )
}

it('shows the market for similar items next to the listing', () => {
  const sold = {
    ...listing,
    id: 8,
    title: 'Used book',
    courseCode: 'MATH-1010',
    price: '$20',
    status: 'sold' as const,
    soldAt: '2026-11-28T12:00:00Z',
  }
  render(
    <ListingDetails
      listing={{ ...listing, courseCode: 'MATH-1010' }}
      listings={[listing, sold]}
      saved={false}
      canMessage
      currentUserId="owner"
      onDeleted={onDeleted}
      onClose={vi.fn()}
      onToggleFavorite={vi.fn()}
      onMessage={vi.fn()}
    />,
  )
  const market = screen.getByRole('region', { name: 'Market for similar items' })
  expect(market).toHaveTextContent('1 sold: average $20')
  expect(market).toHaveTextContent('This listing is $15 below the average sold price.')
})

it('opens a similar listing from the market panel', () => {
  const similar = { ...listing, id: 9, title: 'Other book', courseCode: 'MATH-1010' }
  const onOpenListing = vi.fn()
  render(
    <ListingDetails
      listing={{ ...listing, courseCode: 'MATH-1010' }}
      listings={[similar]}
      onOpenListing={onOpenListing}
      saved={false}
      canMessage
      currentUserId="owner"
      onDeleted={onDeleted}
      onClose={vi.fn()}
      onToggleFavorite={vi.fn()}
      onMessage={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Open Other book' }))
  expect(onOpenListing).toHaveBeenCalledExactlyOnceWith(similar)
})

it('says there are no similar items when no other listings are provided', () => {
  details()
  expect(screen.getByRole('region', { name: 'Market for similar items' })).toHaveTextContent(
    'No similar items yet',
  )
})

function editable(overrides = {}, currentUserId: string | null = 'owner') {
  const onEdited = vi.fn()
  render(
    <ListingDetails
      listing={{ ...listing, status: 'active', ...overrides }}
      saved={false}
      canMessage
      currentUserId={currentUserId}
      onDeleted={onDeleted}
      onEdited={onEdited}
      onClose={vi.fn()}
      onToggleFavorite={vi.fn()}
      onMessage={vi.fn()}
    />,
  )
  return onEdited
}

it('lets the seller edit an active listing', () => {
  editable()
  fireEvent.click(screen.getByRole('button', { name: 'Edit listing' }))
  expect(screen.getByRole('dialog', { name: 'Edit your listing' })).toBeInTheDocument()
})

it.each([
  ['someone else is signed in', {}, 'stranger'],
  ['nobody is signed in', {}, null],
  ['the listing is reserved', { status: 'reserved' as const }, 'owner'],
  ['the listing is sold', { status: 'sold' as const }, 'owner'],
])('does not offer editing when %s', (_name, overrides, user) => {
  editable(overrides, user)
  expect(screen.queryByRole('button', { name: 'Edit listing' })).not.toBeInTheDocument()
})

it.each([
  ['approved', 'Listing updated.'],
  [
    'pending',
    'Listing updated. It changed what reviewers check, so it will be reviewed again before it shows publicly.',
  ],
])('reports a %s edit to the page', async (status, notice) => {
  client.rpc.mockResolvedValue({ data: status, error: null })
  const onEdited = editable()
  fireEvent.click(screen.getByRole('button', { name: 'Edit listing' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(onEdited).toHaveBeenCalledWith(notice))
})

it('returns to the listing when the edit is cancelled', () => {
  editable()
  fireEvent.click(screen.getByRole('button', { name: 'Edit listing' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog', { name: 'Edit your listing' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit listing' })).toBeInTheDocument()
})

function confirm() {
  fireEvent.click(screen.getByRole('button', { name: 'Delete listing' }))
  fireEvent.click(screen.getByRole('button', { name: 'Yes, delete it' }))
}

it.each([
  { name: 'Close listing details', text: '\u00d7' },
  { name: /Save listing/, text: '\u2661 Save listing' },
  { name: /Message seller/, text: 'Message seller \u2192' },
])('renders readable listing action text: $text', ({ name, text }) => {
  details()
  expect(screen.getByRole('button', { name })).toHaveTextContent(text)
})

it('renders a readable campus separator', () => {
  details()
  expect(screen.getByText(/RPI campus/)).toHaveTextContent('RPI campus \u00b7 Listed by Student')
})

it('requires confirmation, supports cancellation, and deletes the owner row and photo', async () => {
  details()
  fireEvent.click(screen.getByRole('button', { name: 'Delete listing' }))
  expect(deleteRows).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Keep listing' }))
  expect(screen.queryByRole('button', { name: 'Yes, delete it' })).not.toBeInTheDocument()
  confirm()
  await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(7, 'Listing deleted.'))
  expect(deletion.eq).toHaveBeenCalledWith('id', 7)
  expect(deletion.eq).toHaveBeenCalledWith('seller_id', 'owner')
  expect(remove).toHaveBeenCalledWith(['owner/book.png'])
})

it.each([null, 'someone-else'])('hides delete controls from non-owners (%s)', (identity) => {
  details(identity)
  expect(screen.queryByRole('button', { name: 'Delete listing' })).not.toBeInTheDocument()
  expect(deleteRows).not.toHaveBeenCalled()
})

it.each([null, 'owner'])(
  'keeps legacy listings without a seller readable without message or delete actions (%s)',
  (identity) => {
    details(identity, null)
    expect(screen.getByRole('heading', { name: 'My book' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete listing' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Message seller/ })).toBeDisabled()
  },
)

it.each(['service', 'network', 'missing'])(
  'keeps the listing after a %s failure and allows retry',
  async (failure) => {
    deletion = query(
      failure === 'service'
        ? { data: null, error: { message: 'Permission denied' } }
        : { data: [], error: null },
    )
    if (failure === 'network') deletion.abortSignal.mockRejectedValueOnce(new Error('Offline'))
    details()
    confirm()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      failure === 'service'
        ? 'Permission denied'
        : failure === 'network'
          ? 'Unable to delete listing'
          : 'no longer available',
    )
    expect(onDeleted).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    deletion = query({ data: [{ id: 7, image_path: null }], error: null })
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete it' }))
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(7, 'Listing deleted.'))
  },
)

it('locks repeated deletion while pending and aborts on unmount', async () => {
  let finish!: (value: unknown) => void
  deletion.abortSignal.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  const { unmount } = details()
  confirm()
  const pending = screen.getByRole('button', { name: 'Deleting…' })
  expect(pending).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Keep listing' })).toBeDisabled()
  fireEvent.click(pending)
  expect(deleteRows).toHaveBeenCalledTimes(1)
  const signal = deletion.abortSignal.mock.calls[0][0] as AbortSignal
  unmount()
  expect(signal.aborted).toBe(true)
  await act(async () => finish({ data: [{ id: 7, image_path: 'owner/book.png' }], error: null }))
  expect(remove).not.toHaveBeenCalled()
  expect(onDeleted).not.toHaveBeenCalled()
})

it.each(['service', 'network'])(
  'reports successful deletion with a photo cleanup %s failure',
  async (failure) => {
    if (failure === 'service')
      remove.mockResolvedValue({ error: { message: 'Storage unavailable' } })
    else remove.mockRejectedValue(new Error('Storage unavailable'))
    details()
    confirm()
    await waitFor(() =>
      expect(onDeleted).toHaveBeenCalledWith(
        7,
        'Listing deleted, but its photo could not be removed.',
      ),
    )
  },
)

it.each([null, 'someone-else/book.png'])(
  'does not remove a missing or foreign photo (%s)',
  async (path) => {
    deletion = query({ data: [{ id: 7, image_path: path }], error: null })
    details()
    confirm()
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(7, 'Listing deleted.'))
    expect(remove).not.toHaveBeenCalled()
  },
)
