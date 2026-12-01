import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { query, session } from './test/client'

it('allows only admins to review reports and closes report review on sign-out', async () => {
  session.user.app_metadata = { group: 'admin' }
  client.rpc.mockReturnValue(query({ data: [], error: null }))
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Review user reports' }))
  expect(await screen.findByRole('heading', { name: 'User reports' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(screen.queryByRole('heading', { name: 'User reports' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Review user reports' })).not.toBeInTheDocument()
})

it('hides report review from regular accounts', async () => {
  await start()
  expect(screen.queryByRole('button', { name: 'Review user reports' })).not.toBeInTheDocument()
})

it('lets a signed-in buyer report a seller from listing details', async () => {
  client.rpc.mockReturnValue(query({ data: 1, error: null }))
  await start()
  fireEvent.click(screen.getByText('Calculus book'))
  fireEvent.click(screen.getByRole('button', { name: 'Report user' }))
  fireEvent.change(screen.getByLabelText('Reason for report'), { target: { value: 'Harassment' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
  expect(await screen.findByText(/Report submitted for admin review/)).toBeInTheDocument()
  expect(client.rpc).toHaveBeenCalledWith('report_user', {
    target_user_id: 'seller-1',
    reason: 'Harassment',
  })
})

it('cancels an in-flight report when the session ends', async () => {
  const request = query(null)
  request.abortSignal.mockReturnValue(new Promise(() => {}))
  client.rpc.mockReturnValue(request)
  await start()
  fireEvent.click(screen.getByText('Calculus book'))
  fireEvent.click(screen.getByRole('button', { name: 'Report user' }))
  fireEvent.change(screen.getByLabelText('Reason for report'), { target: { value: 'Harassment' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(request.abortSignal.mock.calls[0][0].aborted).toBe(true)
})

it('allows only admins to open user management and closes it on sign-out', async () => {
  session.user.app_metadata = { group: 'admin' }
  client.rpc.mockReturnValue(query({ data: [], error: null }))
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Manage users' }))
  expect(await screen.findByRole('heading', { name: 'Manage users' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(screen.queryByRole('heading', { name: 'Manage users' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Manage users' })).not.toBeInTheDocument()
})

const { client, queries } = vi.hoisted(() => ({
  queries: vi.fn(),
  client: {
    channel: vi.fn(),
    removeChannel: vi.fn(),
    from: vi.fn(),
    rpc: vi.fn(),
    auth: { getUser: vi.fn() },
    storage: { from: vi.fn() },
  },
}))
const bucket = { upload: vi.fn(), remove: vi.fn(), getPublicUrl: vi.fn() }
vi.mock('./lib/supabase', () => ({ supabase: client }))
const auth = vi.hoisted(() => ({ signedIn: true }))
vi.mock('./Auth', () => ({
  default: function TestAuth({ onSessionChange }: { onSessionChange: (value: unknown) => void }) {
    useEffect(() => {
      onSessionChange(auth.signedIn ? session : null)
    }, [onSessionChange])
    return <button onClick={() => onSessionChange(null)}>Test sign out</button>
  },
}))
vi.mock('./Messages', () => ({
  default: ({
    isOpen,
    onClose,
    initialMemberId,
  }: {
    isOpen: boolean
    onClose: () => void
    initialMemberId?: string
  }) =>
    isOpen ? (
      <>
        <span>Contacting {initialMemberId}</span>
        <button onClick={onClose}>Test close messages</button>
      </>
    ) : null,
}))
const rows = [
  {
    id: 1,
    name: 'Calculus book',
    price: 12,
    category: 'Textbooks',
    condition: 'New',
    seller_id: 'seller-1',
  },
  {
    id: 2,
    name: 'Desk lamp',
    price: 5.5,
    category: 'Electronics',
    condition: null,
    seller_id: 'seller-2',
  },
]
const members = [
  { id: 'seller-1', full_name: 'Calculus Seller' },
  { id: 'seller-2', full_name: 'Lamp Seller' },
]
let paymentSetting: boolean | null
beforeEach(() => {
  paymentSetting = true
  vi.resetAllMocks()
  auth.signedIn = true
  client.from.mockImplementation((table: string) =>
    table === 'marketplace_settings'
      ? query({
          data: paymentSetting === null ? null : { fake_money_enabled: paymentSetting },
          error: null,
        })
      : [
            'listing_favorites',
            'purchases',
            'fake_wallets',
            'marketplace_transactions',
            'seller_ratings',
          ].includes(table)
        ? query({ data: [], error: null })
        : queries(table),
  )
  const channel = { on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() }
  client.channel.mockReturnValue(channel)
  session.user.app_metadata = {}
  queries.mockImplementation((table: string) =>
    query({
      data: table === 'messaging_members' ? members : table === 'listings' ? rows : [],
      error: null,
    }),
  )
  client.auth.getUser.mockResolvedValue({ data: { user: { id: 'self' } } })
  client.storage.from.mockReturnValue(bucket)
  bucket.upload.mockResolvedValue({ error: null })
  bucket.remove.mockResolvedValue({ error: null })
  bucket.getPublicUrl.mockImplementation((path: string) => ({
    data: { publicUrl: `https://cdn.test/${path}` },
  }))
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn().mockReturnValue('blob:preview'),
      revokeObjectURL: vi.fn(),
    }),
  )
})
it('shows each listing username instead of the generic student label', async () => {
  await start()
  expect(screen.getByText('Listed by Calculus Seller')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Calculus book'))
  expect(
    within(screen.getByRole('dialog')).getByText(/Listed by Calculus Seller/),
  ).toBeInTheDocument()
})

it('keeps known seller names when another legacy listing has no seller', async () => {
  const directory = query({ data: members, error: null })
  directory.in.mockImplementation((_field: string, ids: unknown[]) =>
    query({
      data: ids.includes(null) ? null : members,
      error: ids.includes(null) ? { message: 'Invalid seller ID' } : null,
    }),
  )
  queries.mockImplementation((table: string) =>
    table === 'messaging_members'
      ? directory
      : query({ data: [{ ...rows[0], seller_id: null }, rows[1]], error: null }),
  )
  await start()
  expect(screen.getByText('Listed by Lamp Seller')).toBeInTheDocument()
  expect(screen.getByText('Listed by RPI student')).toBeInTheDocument()
})

it('lets the seller edit their listing, then reloads the marketplace and says so', async () => {
  queries.mockImplementation((table: string) =>
    query({
      data: table === 'messaging_members' ? members : [{ ...rows[0], seller_id: 'self' }, rows[1]],
      error: null,
    }),
  )
  client.rpc.mockResolvedValue({ data: 'approved', error: null })
  await start()
  const loadsBefore = queries.mock.calls.filter(([table]) => table === 'listings').length
  fireEvent.click(screen.getByText('Calculus book'))
  fireEvent.click(screen.getByRole('button', { name: 'Edit listing' }))
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '$7' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Listing updated.')
  expect(client.rpc).toHaveBeenCalledWith(
    'edit_listing',
    expect.objectContaining({ p_listing_id: 1, p_price: 7 }),
  )
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await waitFor(() =>
    expect(queries.mock.calls.filter(([table]) => table === 'listings').length).toBeGreaterThan(
      loadsBefore,
    ),
  )
})

it('does not offer Edit on someone else’s listing', async () => {
  queries.mockImplementation((table: string) =>
    query({ data: table === 'messaging_members' ? members : rows, error: null }),
  )
  await start()
  fireEvent.click(screen.getByText('Calculus book'))
  expect(screen.queryByRole('button', { name: 'Edit listing' })).not.toBeInTheDocument()
})

it('removes a deleted owner listing from the marketplace and saved listings', async () => {
  queries.mockImplementation((table: string) =>
    query({
      data: table === 'messaging_members' ? members : [{ ...rows[0], seller_id: 'self' }, rows[1]],
      error: null,
    }),
  )
  await start()
  fireEvent.click(screen.getAllByRole('button', { name: 'Save listing' })[0])
  fireEvent.click(screen.getByText('Calculus book'))
  const deletion = query({ data: [{ id: 1, image_path: null }], error: null })
  queries.mockReturnValue({ delete: vi.fn().mockReturnValue(deletion) })
  fireEvent.click(screen.getByRole('button', { name: 'Delete listing' }))
  fireEvent.click(screen.getByRole('button', { name: 'Yes, delete it' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Listing deleted.')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.queryByText('Calculus book')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Remove from favorites' })).not.toBeInTheDocument()
  expect(screen.getByText('Desk lamp')).toBeInTheDocument()
})
afterEach(() => vi.unstubAllGlobals())
async function start() {
  render(<App />)
  await screen.findByText('Calculus book')
}

it('lets a group admin turn fake money off and back on', async () => {
  session.user.app_metadata = { group: 'admin' }
  client.rpc.mockReturnValue(query({ data: null, error: null }))
  window.history.replaceState(null, '', '#profile')
  try {
    render(<App />)
    const toggle = await screen.findByRole('switch', { name: 'Fake money' })
    fireEvent.click(toggle)
    await waitFor(() => expect(toggle).not.toBeChecked())
    expect(client.rpc).toHaveBeenCalledWith('set_fake_money_enabled', { p_enabled: false })
    fireEvent.click(toggle)
    await waitFor(() => expect(toggle).toBeChecked())
    expect(client.rpc).toHaveBeenCalledWith('set_fake_money_enabled', { p_enabled: true })
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

it('uses in-person checkout without showing a demo wallet', async () => {
  paymentSetting = false
  client.rpc.mockReturnValue(query({ data: null, error: null }))
  await start()
  fireEvent.click(screen.getByText('Desk lamp'))
  fireEvent.click(screen.getByRole('button', { name: 'Buy item' }))
  const dialog = screen.getByRole('dialog', { name: 'Confirm purchase' })
  expect(dialog).toHaveTextContent(/pay in person/i)
  expect(dialog).not.toHaveTextContent('Current balance')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm purchase' }))
  await waitFor(() =>
    expect(client.rpc).toHaveBeenCalledWith('start_purchase', {
      p_listing_id: 2,
      p_fake_money_enabled: false,
    }),
  )
})

it('refreshes changed checkout terms and waits for a second confirmation', async () => {
  client.rpc.mockReturnValueOnce(
    query({ data: null, error: { code: 'PT409', message: 'Payment mode changed' } }),
  )
  await start()
  fireEvent.click(screen.getByText('Desk lamp'))
  fireEvent.click(screen.getByRole('button', { name: 'Buy item' }))
  paymentSetting = false
  const dialog = screen.getByRole('dialog', { name: 'Confirm purchase' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm purchase' }))
  await within(dialog).findByText(/pay in person/i)
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Payment mode changed')
  expect(client.rpc.mock.calls.filter(([name]) => name === 'start_purchase')).toHaveLength(1)
})
async function sell(price = '15') {
  await start()
  fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
  fireEvent.change(screen.getByLabelText('Item title'), { target: { value: ' New book ' } })
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: price } })
}
it('renders prices, conditions, sellers and filters by category and search', async () => {
  await start()
  expect(screen.getByText('$5.50')).toBeInTheDocument()
  expect(screen.getByText('$12')).toBeInTheDocument()
  expect(screen.getByText('Good condition')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Textbooks' }))
  expect(screen.queryByText('Desk lamp')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Search listings'), { target: { value: 'MISSING' } })
  expect(screen.getByText('No listings found')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
  expect(screen.getByText('Calculus book')).toBeInTheDocument()
})

it('selects multiple marketplace categories, toggles one off, and resets all', async () => {
  await start()
  const textbooks = screen.getByRole('button', { name: 'Textbooks' })
  const electronics = screen.getByRole('button', { name: 'Electronics' })
  fireEvent.click(textbooks)
  fireEvent.click(electronics)
  expect(textbooks).toHaveAttribute('aria-pressed', 'true')
  expect(electronics).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Calculus book')).toBeInTheDocument()
  expect(screen.getByText('Desk lamp')).toBeInTheDocument()
  fireEvent.click(textbooks)
  expect(textbooks).toHaveAttribute('aria-pressed', 'false')
  expect(screen.queryByText('Calculus book')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'All listings' }))

  expect(screen.getByText('Calculus book')).toBeInTheDocument()
  expect(electronics).toHaveAttribute('aria-pressed', 'false')
})

it.each([
  ['native array', ['Textbooks', 'Furniture']],
  ['legacy array literal', '{Textbooks,Furniture}'],
  ['legacy JSON array', '["Textbooks","Furniture"]'],
])('displays and searches all categories from a %s listing', async (_format, category) => {
  queries.mockImplementation((table: string) =>
    query({
      data: table === 'messaging_members' ? members : [{ ...rows[0], category }],
      error: null,
    }),
  )
  await start()
  expect(screen.getByText(/RPI campus.*Textbooks, Furniture/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Furniture' }))
  expect(screen.getByText('Calculus book')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Search listings'), { target: { value: 'furniture' } })
  expect(screen.getByText('Calculus book')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Calculus book'))
  expect(within(screen.getByRole('dialog')).getByText('Textbooks, Furniture')).toBeInTheDocument()
})

it('requires a selling category and submits multiple selections in canonical order for approval', async () => {
  await sell()
  const dialog = within(screen.getByRole('dialog'))
  fireEvent.click(dialog.getByRole('button', { name: 'Textbooks' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('at least one category')
  expect(client.auth.getUser).not.toHaveBeenCalled()
  fireEvent.click(dialog.getByRole('button', { name: 'Furniture' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Electronics' }))
  const insert = query({ data: { ...rows[0], id: 3 }, error: null })
  queries.mockReturnValue(insert)
  fireEvent.click(dialog.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('status')).toHaveTextContent('submitted for review')
  expect(insert.insert).toHaveBeenCalledWith(
    expect.objectContaining({ category: ['Electronics', 'Furniture'] }),
  )
  expect(screen.queryByText('New book')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
  expect(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Textbooks' }),
  ).toHaveAttribute('aria-pressed', 'true')
  expect(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Furniture' }),
  ).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByLabelText('Condition')).toHaveValue('Good condition')
})
it('toggles favorites without opening details and supports keyboard details', async () => {
  await start()
  fireEvent.click(screen.getAllByRole('button', { name: 'Save listing' })[0])
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Remove from favorites' }))
  fireEvent.keyDown(screen.getByText('Calculus book').closest('article')!, { key: 'Enter' })
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Calculus book')
  expect(
    within(screen.getByRole('dialog')).getByRole('button', { name: /Message seller/ }),
  ).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Close listing details' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
it('opens a direct message conversation with the listing seller', async () => {
  await start()
  fireEvent.click(screen.getByText('Calculus book'))
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: /Message seller/ }),
  )
  expect(await screen.findByText('Contacting seller-1')).toBeInTheDocument()
})
it('shows listing service errors', async () => {
  queries.mockReturnValue(query({ data: null, error: { message: 'Listing service offline' } }))
  render(<App />)
  expect(await screen.findByText('Listing service offline')).toBeInTheDocument()
})

it.each(['denied', 'rejected'])(
  'shows other sellers listings when seller names are %s',
  async (failure) => {
    const directory = query({ data: null, error: { message: 'Directory access denied' } })
    if (failure === 'rejected') directory.in.mockRejectedValueOnce(new Error('Directory offline'))
    queries.mockImplementation((table: string) =>
      table === 'listings' ? query({ data: rows, error: null }) : directory,
    )
    await start()
    expect(screen.getByText('Desk lamp')).toBeInTheDocument()
    expect(screen.getAllByText('Listed by RPI student')).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  },
)
it.each(['-1', 'abc', '', '   ', 'Infinity'])('rejects invalid price %s', async (price) => {
  await sell(price)
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('valid price')
  expect(client.auth.getUser).not.toHaveBeenCalled()
})
it('opens messages for a session and closes them on sign out', async () => {
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Messages' }))
  fireEvent.click(screen.getByRole('button', { name: 'Test close messages' }))
  expect(screen.queryByText('Test close messages')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Messages' }))
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(screen.queryByText('Test close messages')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Messages' })).not.toBeInTheDocument()
})
it('changes categories and condition and cancels the selling form', async () => {
  await sell()
  const dialog = within(screen.getByRole('dialog'))
  fireEvent.click(dialog.getByRole('button', { name: 'Furniture' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Textbooks' }))
  fireEvent.change(screen.getByLabelText('Condition'), { target: { value: 'Fair' } })
  expect(dialog.getByRole('button', { name: 'Furniture' })).toHaveAttribute('aria-pressed', 'true')
  expect(dialog.getByRole('button', { name: 'Textbooks' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByLabelText('Condition')).toHaveValue('Fair')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
it('requires authentication before creating a listing', async () => {
  await sell()
  client.auth.getUser.mockResolvedValue({ data: { user: null } })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('sign in')
})
it('submits a listing for approval without publishing it immediately', async () => {
  await sell()
  const insert = query({ data: { ...rows[0], id: 3, name: 'New book', price: 15 }, error: null })
  queries.mockReturnValue(insert)
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('status')).toHaveTextContent('submitted for review')
  expect(screen.queryByText('New book')).not.toBeInTheDocument()
  expect(insert.insert).toHaveBeenCalledWith({
    name: 'New book',
    description: null,
    price: 15,
    category: ['Textbooks'],
    condition: 'Good condition',
    seller_id: 'self',
    image_path: null,
    course_code: null,
  })
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})
it('preserves the listing form after a failed insert', async () => {
  await sell()
  queries.mockReturnValue(query({ data: null, error: { message: 'Insert denied' } }))
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Insert denied')
  expect(screen.getByLabelText('Item title')).toHaveValue(' New book ')
})

const photo = () => new File(['x'], 'lamp.png', { type: 'image/png' })
function choosePhoto(file = photo()) {
  fireEvent.change(screen.getByLabelText('Choose photo'), { target: { files: [file] } })
}
it('shows a listing photo from storage and renders a local empty state for missing photos', async () => {
  queries.mockImplementation((table: string) =>
    query({
      data:
        table === 'messaging_members'
          ? members
          : [{ ...rows[0], image_path: 'seller/book.png' }, rows[1]],
      error: null,
    }),
  )
  await start()
  expect(screen.getByAltText('Calculus book')).toHaveAttribute(
    'src',
    'https://cdn.test/seller/book.png',
  )
  const lamp = screen.getByText('Desk lamp').closest('article')!
  expect(within(lamp).getByText('No photo')).toBeInTheDocument()
  expect(within(lamp).queryByRole('img')).not.toBeInTheDocument()
  fireEvent.click(screen.getByText('Desk lamp'))
  expect(within(screen.getByRole('dialog')).getByText('No photo')).toBeInTheDocument()
})
it('uploads the chosen photo and saves its path with the listing', async () => {
  await sell()
  choosePhoto()
  const insert = query({
    data: { ...rows[0], id: 3, name: 'New book', price: 15, image_path: 'self/uploaded.png' },
    error: null,
  })
  queries.mockReturnValue(insert)
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('status')).toHaveTextContent('submitted for review')
  const [path, file, options] = bucket.upload.mock.calls[0]
  expect(path).toMatch(/^self\/.+\.png$/)
  expect(file).toBeInstanceOf(File)
  expect(options).toEqual({ contentType: 'image/png', upsert: false })
  expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({ image_path: path }))
  expect(screen.queryByAltText('New book')).not.toBeInTheDocument()
  expect(bucket.remove).not.toHaveBeenCalled()
})
it('rejects an unsupported photo before anything is uploaded', async () => {
  await sell()
  choosePhoto(new File(['x'], 'a.gif', { type: 'image/gif' }))
  expect(screen.getByRole('alert')).toHaveTextContent('JPEG, PNG, or WebP')
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await waitFor(() => expect(screen.getByText('Calculus book')).toBeInTheDocument())
  expect(bucket.upload).not.toHaveBeenCalled()
})
it('keeps the form and skips the insert when the upload fails', async () => {
  await sell()
  choosePhoto()
  bucket.upload.mockResolvedValue({ error: { message: 'Upload denied' } })
  const insert = query({ data: null, error: null })
  queries.mockReturnValue(insert)
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload denied')
  expect(insert.insert).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Item title')).toHaveValue(' New book ')
  expect(screen.getByRole('button', { name: 'Post listing' })).toBeEnabled()
})
it('removes the uploaded photo when the listing insert fails', async () => {
  await sell()
  choosePhoto()
  queries.mockReturnValue(query({ data: null, error: { message: 'Insert denied' } }))
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Insert denied')
  expect(bucket.remove).toHaveBeenCalledWith([bucket.upload.mock.calls[0][0]])
})
it('clears the chosen photo after posting', async () => {
  await sell()
  choosePhoto()
  queries.mockReturnValue(query({ data: { ...rows[0], id: 3, name: 'New book' }, error: null }))
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
  expect(screen.queryByAltText('Selected photo preview')).not.toBeInTheDocument()
})

it('requests only approved listings for the public marketplace', async () => {
  const listings = query({ data: rows, error: null })
  queries.mockImplementation((table: string) =>
    table === 'listings' ? listings : query({ data: members, error: null }),
  )
  await start()
  expect(listings.eq).toHaveBeenCalledWith('moderation_status', 'approved')
})

it('hides admin moderation from regular users', async () => {
  await start()
  expect(screen.queryByRole('button', { name: 'Moderate listings' })).not.toBeInTheDocument()
})

it('lets admins open moderation and closes it on sign-out', async () => {
  session.user.app_metadata = { group: 'admin' }
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Moderate listings' }))
  expect(await screen.findByRole('heading', { name: 'Listing moderation' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'RenSeller home' }))
  expect(await screen.findByRole('heading', { name: 'Freshly listed' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Moderate listings' }))
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(screen.queryByRole('heading', { name: 'Listing moderation' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Moderate listings' })).not.toBeInTheDocument()
})

it('removes a moderated listing from the marketplace after confirmation', async () => {
  session.user.app_metadata = { group: 'admin' }
  queries.mockImplementation((table: string) =>
    query({
      data:
        table === 'messaging_members'
          ? members
          : rows.map((row) => ({ ...row, moderation_status: 'approved' })),
      error: null,
    }),
  )
  await start()
  fireEvent.click(screen.getAllByRole('button', { name: 'Save listing' })[0])
  fireEvent.click(screen.getByRole('button', { name: 'Moderate listings' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Review Calculus book' }))
  fireEvent.change(screen.getByLabelText('Moderation reason'), {
    target: { value: 'Prohibited item' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  client.rpc.mockImplementation(() => {
    queries.mockImplementation((table: string) =>
      query({ data: table === 'messaging_members' ? members : [rows[1]], error: null }),
    )
    return query({ data: null, error: null })
  })
  fireEvent.click(screen.getByRole('button', { name: 'Confirm remove' }))
  await screen.findByText(/Listing updated/)
  fireEvent.click(screen.getByRole('link', { name: 'RenSeller home' }))
  expect(await screen.findByText('Desk lamp')).toBeInTheDocument()
  expect(screen.queryByText('Calculus book')).not.toBeInTheDocument()
})

it('view all listings clears both search and category filters', async () => {
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Textbooks' }))
  fireEvent.change(screen.getByLabelText('Search listings'), { target: { value: 'missing' } })
  fireEvent.click(screen.getByRole('button', { name: 'View all listings' }))
  expect(screen.getByLabelText('Search listings')).toHaveValue('')
  expect(screen.getByText('Calculus book')).toBeInTheDocument()
  expect(screen.getByText('Desk lamp')).toBeInTheDocument()
})

it('keeps an unfinished listing when cancelled and releases replaced photo previews', async () => {
  vi.mocked(URL.createObjectURL)
    .mockReturnValueOnce('blob:preview')
    .mockReturnValueOnce('blob:replacement')
  const { unmount } = render(<App />)
  await screen.findByText('Calculus book')
  fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
  fireEvent.change(screen.getByLabelText('Item title'), { target: { value: 'Draft book' } })
  choosePhoto()
  expect(screen.getByAltText('Listing photo preview')).toHaveAttribute('src', 'blob:preview')
  choosePhoto(new File(['another'], 'book.webp', { type: 'image/webp' }))
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:replacement')
  fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
  expect(screen.getByLabelText('Item title')).toHaveValue('Draft book')
  unmount()
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3)
})

it('closes details on the backdrop and preserves the dialog when its content is clicked', async () => {
  await start()
  fireEvent.click(screen.getByText('Calculus book'))
  fireEvent.mouseDown(screen.getByRole('dialog'))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  fireEvent.mouseDown(screen.getByRole('dialog').parentElement!)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it.each(['authentication', 'upload', 'insert'])(
  'recovers the listing form after a rejected %s request',
  async (stage) => {
    await sell()
    if (stage === 'authentication')
      client.auth.getUser.mockRejectedValueOnce(new Error('Connection lost'))
    if (stage === 'upload') {
      choosePhoto()
      bucket.upload.mockRejectedValueOnce(new Error('Connection lost'))
    }
    if (stage === 'insert') {
      const insert = query({ data: null, error: null })
      insert.single.mockRejectedValueOnce(new Error('Connection lost'))
      queries.mockReturnValue(insert)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to post listing')
    expect(screen.getByRole('button', { name: 'Post listing' })).toBeEnabled()
    expect(screen.getByLabelText('Item title')).toHaveValue(' New book ')
  },
)

it('keeps a pending listing locked until authentication and posting finish', async () => {
  await sell()
  let finish!: (result: unknown) => void
  client.auth.getUser.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(screen.getByRole('button', { name: 'Posting…' })).toBeDisabled()
  expect(screen.getByLabelText('Item title')).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
  fireEvent.mouseDown(screen.getByRole('dialog').parentElement!)
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  await act(async () => finish({ data: { user: { id: 'self' } } }))
  expect(await screen.findByRole('status')).toHaveTextContent('submitted for review')
  expect(client.auth.getUser).toHaveBeenCalledTimes(1)
})

it('reports a rejected marketplace request and lets the visitor retry', async () => {
  const failed = query({ data: null, error: null })
  failed.order.mockRejectedValueOnce(new Error('Connection lost'))
  queries.mockReturnValueOnce(failed)
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load listings')
  fireEvent.click(screen.getByRole('button', { name: 'Retry listings' }))
  expect(await screen.findByText('Calculus book')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('does not fetch seller details after the marketplace unmounts', async () => {
  let finish!: (result: unknown) => void
  const request = query({ data: null, error: null })
  request.order.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  queries.mockReturnValueOnce(request)
  const { unmount } = render(<App />)
  unmount()
  await act(async () => finish({ data: rows, error: null }))
  expect(client.from).not.toHaveBeenCalledWith('messaging_members')
})

it('opens filters, filters by condition, sorts by price, and resets the filters', async () => {
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
  expect(screen.getByRole('button', { name: 'Filter' })).toHaveAttribute('aria-expanded', 'true')
  fireEvent.change(screen.getByLabelText('Item condition'), { target: { value: 'New' } })
  expect(screen.getByText('Calculus book')).toBeInTheDocument()
  expect(screen.queryByText('Desk lamp')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'View all listings' }))
  fireEvent.change(screen.getByLabelText('Sort listings'), { target: { value: 'price-asc' } })
  expect(
    screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
  ).toEqual(['Desk lamp', 'Calculus book'])
  fireEvent.change(screen.getByLabelText('Sort listings'), { target: { value: 'price-desc' } })
  expect(
    screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
  ).toEqual(['Calculus book', 'Desk lamp'])
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
  expect(screen.queryByLabelText('Sort listings')).not.toBeInTheDocument()
})

it('closes the selling form when the session ends', async () => {
  await sell()
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Sell an item/ })).not.toBeInTheDocument()
})

const courseRows = [
  { ...rows[0], course_code: 'MATH-1010' },
  { ...rows[1], course_code: null },
]
function listingsWith(data: unknown[]) {
  const listings = query({ data, error: null })
  queries.mockImplementation((table: string) =>
    table === 'listings'
      ? listings
      : query({ data: table === 'messaging_members' ? members : [], error: null }),
  )
  return listings
}
async function sellWithInsert() {
  await sell()
  const insert = query({ data: { ...rows[0], id: 3 }, error: null })
  queries.mockReturnValue(insert)
  // Wrapped because the chain is thenable and an async function would unwrap it into plain data.
  return { chain: insert }
}

it.each([
  ['  Includes the power cable.  ', 'Includes the power cable.'],
  ['  ', null],
  ['x'.repeat(1000), 'x'.repeat(1000)],
])('stores the optional description as %j', async (typed, saved) => {
  const { chain } = await sellWithInsert()
  fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: typed } })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await waitFor(() =>
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ description: saved })),
  )
})

it('rejects descriptions longer than 1,000 characters before posting', async () => {
  const { chain } = await sellWithInsert()
  fireEvent.change(screen.getByLabelText('Description (optional)'), {
    target: { value: 'x'.repeat(1001) },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('1,000 characters')
  expect(chain.insert).not.toHaveBeenCalled()
})

it('reads and displays the saved description as plain text in listing details', async () => {
  const description = '<b>Includes the power cable.</b>'
  const listings = query({ data: [{ ...rows[0], description }, rows[1]], error: null })
  queries.mockImplementation((table: string) =>
    table === 'listings' ? listings : query({ data: members, error: null }),
  )
  await start()
  expect(listings.select).toHaveBeenCalledWith(expect.stringContaining('description'))
  fireEvent.click(screen.getByText('Calculus book'))
  expect(within(screen.getByRole('dialog')).getByText(description)).toBeInTheDocument()
})

it('offers an optional course field only while Textbooks is selected', async () => {
  await sell()
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByLabelText(/Course/)).toBeInTheDocument()
  fireEvent.click(dialog.getByRole('button', { name: 'Textbooks' }))
  expect(dialog.queryByLabelText(/Course/)).not.toBeInTheDocument()
  fireEvent.click(dialog.getByRole('button', { name: 'Textbooks' }))
  expect(dialog.getByLabelText(/Course/)).toBeInTheDocument()
})
it.each([
  ['math 1010', 'MATH-1010'],
  ['csci1100', 'CSCI-1100'],
  ['  phys_1100 ', 'PHYS-1100'],
])('saves the course %j as %s', async (typed, saved) => {
  const { chain } = await sellWithInsert()
  fireEvent.change(screen.getByLabelText(/Course/), { target: { value: typed } })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await waitFor(() =>
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ course_code: saved })),
  )
})
it('saves no course when the field is left blank', async () => {
  const { chain } = await sellWithInsert()
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await waitFor(() =>
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ course_code: null })),
  )
})
it('rejects a course that is not in the form DEPT-1234 before posting', async () => {
  const { chain } = await sellWithInsert()
  fireEvent.change(screen.getByLabelText(/Course/), { target: { value: 'hello' } })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('like MATH-1010')
  expect(chain.insert).not.toHaveBeenCalled()
  expect(client.auth.getUser).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Item title')).toHaveValue(' New book ')
})
it('ignores a typed course when the item is no longer a textbook', async () => {
  const { chain } = await sellWithInsert()
  const dialog = within(screen.getByRole('dialog'))
  fireEvent.change(screen.getByLabelText(/Course/), { target: { value: 'math 1010' } })
  fireEvent.click(dialog.getByRole('button', { name: 'Furniture' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Textbooks' }))
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await waitFor(() =>
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ course_code: null })),
  )
})
it('clears the course field after a listing is posted', async () => {
  await sellWithInsert()
  fireEvent.change(screen.getByLabelText(/Course/), { target: { value: 'math 1010' } })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
  expect(screen.getByLabelText(/Course/)).toHaveValue('')
})
it('asks the database for each listing course', async () => {
  const listings = listingsWith(courseRows)
  await start()
  expect(listings.select).toHaveBeenCalledWith(expect.stringContaining('course_code'))
})
it('shows the course on the listing card and in the details', async () => {
  listingsWith(courseRows)
  await start()
  const card = within(screen.getByText('Calculus book').closest('article')!)
  expect(card.getByText(/For MATH-1010/)).toBeInTheDocument()
  expect(
    within(screen.getByText('Desk lamp').closest('article')!).queryByText(/^For /),
  ).not.toBeInTheDocument()
  fireEvent.click(screen.getByText('Calculus book'))
  expect(within(screen.getByRole('dialog')).getByText(/Course: MATH-1010/)).toBeInTheDocument()
})
it.each(['math 1010', 'math1010', 'MATH-1010', 'Math_1010', 'math'])(
  'finds a textbook when searching for the course %j',
  async (typed) => {
    listingsWith(courseRows)
    await start()
    fireEvent.change(screen.getByLabelText('Search listings'), { target: { value: typed } })
    expect(screen.getByText('Calculus book')).toBeInTheDocument()
    expect(screen.queryByText('Desk lamp')).not.toBeInTheDocument()
  },
)
it('does not match a textbook for a different course', async () => {
  listingsWith(courseRows)
  await start()
  fireEvent.change(screen.getByLabelText('Search listings'), { target: { value: 'csci 1100' } })
  expect(screen.getByText('No listings found')).toBeInTheDocument()
})

it('offers the schedule upload on the home page and reads a schedule with the signed-in token', async () => {
  const schedule = { courses: [{ code: 'MATH-1010', title: 'Calculus I' }] }
  const response = new Response(JSON.stringify(schedule), { status: 200 })
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Upload your schedule' }))
  fireEvent.change(screen.getByLabelText('Schedule file'), {
    target: { files: [new File(['x'], 's.png', { type: 'image/png' })] },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Read my schedule' }))
  expect(await screen.findByText('MATH-1010')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/schedule/extract',
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Save courses' }))
  expect(screen.getByRole('status')).toHaveTextContent('MATH-1010')
})

const onHomePage = () => screen.getByRole('heading', { name: /Find your next/ })
it('returns to the home page when a student signs out from their profile', async () => {
  window.location.hash = '#profile'
  render(<App />)
  await screen.findByRole('heading', { name: 'Profile' })
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(await screen.findByRole('heading', { name: /Find your next/ })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Profile' })).not.toBeInTheDocument()
  expect(window.location.hash).toBe('#top')
})
it('returns to the home page when a student signs out from a seller profile', async () => {
  await start()
  fireEvent.click(screen.getAllByRole('button', { name: /Listed by Calculus Seller/ }).at(-1)!)
  expect(
    (await screen.findAllByRole('heading', { name: 'Calculus Seller' })).length,
  ).toBeGreaterThan(0)
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(await screen.findByRole('heading', { name: /Find your next/ })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Calculus Seller' })).not.toBeInTheDocument()
})
it('clears the search when a student signs out', async () => {
  await start()
  fireEvent.change(screen.getByLabelText('Search listings'), { target: { value: 'calculus' } })
  fireEvent.click(screen.getByRole('button', { name: 'Test sign out' }))
  expect(screen.getByLabelText('Search listings')).toHaveValue('')
})
it('stays on the profile page when no one was signed in to begin with', async () => {
  auth.signedIn = false
  window.location.hash = '#profile'
  render(<App />)
  await screen.findByRole('heading', { name: 'Profile' })
  expect(window.location.hash).toBe('#profile')
  expect(screen.queryByRole('heading', { name: /Find your next/ })).not.toBeInTheDocument()
})
it('does not send a student home just because a signed-in session is refreshed', async () => {
  window.location.hash = '#profile'
  render(<App />)
  await screen.findByRole('heading', { name: 'Profile' })
  expect(window.location.hash).toBe('#profile')
  expect(() => onHomePage()).toThrow()
})

function openPhotoDraft() {
  fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
  const photo = new File(['photo'], 'lamp.jpg', { type: 'image/jpeg' })
  fireEvent.change(screen.getByLabelText('Choose photo'), { target: { files: [photo] } })
  return photo
}

const photoDraft = {
  title: 'Black desk lamp',
  description: 'Black desk lamp with an adjustable arm.',
  category: 'Furniture',
  condition: 'Fair',
  item_type: 'desk lamp',
}

it('uses one photo picker for preview, authenticated suggestions, and posting', async () => {
  const request = vi.fn().mockResolvedValue(Response.json(photoDraft))
  vi.stubGlobal('fetch', request)
  await start()
  fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
  const dialog = screen.getByRole('dialog')
  const picker = within(dialog).getByLabelText('Choose photo')
  expect(Array.from(dialog.querySelectorAll('input[type="file"]'))).toEqual([picker])
  const photo = new File(['phone photo'], 'lamp.jpg', { type: 'image/jpeg' })
  fireEvent.change(picker, { target: { files: [photo] } })
  expect(screen.getByAltText('Listing photo preview')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Fill from photo' }))
  await waitFor(() => expect(screen.getByLabelText('Item title')).toHaveValue('Black desk lamp'))
  expect(screen.getByLabelText('Description (optional)')).toHaveValue(photoDraft.description)
  expect(
    within(screen.getByRole('dialog')).getByRole('button', { name: /Furniture/ }),
  ).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('Condition')).toHaveValue('Fair')
  expect(request).toHaveBeenCalledWith(
    '/api/listings/photo-draft',
    expect.objectContaining({
      method: 'POST',
      headers: { Authorization: 'Bearer test-token', 'Content-Type': 'image/jpeg' },
      body: photo,
    }),
  )
  expect(bucket.upload).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '12' } })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await waitFor(() =>
    expect(bucket.upload).toHaveBeenCalledWith(
      expect.stringMatching(/\.jpg$/),
      photo,
      expect.objectContaining({ contentType: 'image/jpeg' }),
    ),
  )
})

it('uses the median price of similar sold listings and keeps the price editable', async () => {
  const sold = (
    id: number,
    name: string,
    price: number,
    category = 'Furniture',
    status = 'sold',
  ) => ({
    id,
    name,
    price,
    category: [category],
    status,
    condition: 'Fair',
    seller_id: 'user-2',
    image_path: null,
    profiles: null,
  })
  const result = {
    data: [
      sold(1, 'Calculus book', 12, 'Textbooks', 'active'),
      sold(2, 'Adjustable desk lamp', 8),
      sold(3, 'Desk lamp in white', 12),
      sold(4, 'Desk lamp', 40),
      sold(5, 'Desk lamp', 900, 'Furniture', 'active'),
      sold(6, 'Standing lamp', 500),
      sold(7, 'Desk lamp', 900, 'Electronics'),
    ],
    error: null,
  }
  queries.mockImplementation((table: string) =>
    table === 'listings' ? query(result) : query({ data: members, error: null }),
  )
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(photoDraft)))
  await start()
  openPhotoDraft()
  fireEvent.click(screen.getByRole('button', { name: 'Fill from photo' }))
  expect(await screen.findByText(/median.*3 similar sold listings/i)).toBeInTheDocument()
  expect(screen.getByLabelText('Price')).toHaveValue('12')
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '14' } })
  expect(screen.getByLabelText('Price')).toHaveValue('14')
})

it('preserves manual fields and reports insufficient sold listings', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(photoDraft)))
  await start()
  openPhotoDraft()
  fireEvent.change(screen.getByLabelText('Description (optional)'), {
    target: { value: 'I am including a spare bulb.' },
  })
  fireEvent.change(screen.getByLabelText('Item title'), { target: { value: 'My lamp' } })
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '15' } })
  fireEvent.change(screen.getByLabelText('Condition'), { target: { value: 'New' } })
  const dialog = within(screen.getByRole('dialog'))
  fireEvent.click(dialog.getByRole('button', { name: /Electronics/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Fill from photo' }))
  expect(await screen.findByText(/not enough similar sold listings/i)).toBeInTheDocument()
  expect(screen.getByLabelText('Description (optional)')).toHaveValue(
    'I am including a spare bulb.',
  )
  expect(screen.getByLabelText('Item title')).toHaveValue('My lamp')
  expect(screen.getByLabelText('Price')).toHaveValue('15')
  expect(screen.getByLabelText('Condition')).toHaveValue('New')
  expect(dialog.getByRole('button', { name: /Electronics/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

it('leaves manual listing available when photo analysis fails', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 502 })))
  await start()
  openPhotoDraft()
  fireEvent.click(screen.getByRole('button', { name: 'Fill from photo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('You can enter the details manually')
  expect(screen.getByRole('button', { name: 'Fill from photo' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Post listing' })).toBeEnabled()
})

it('discards an in-flight suggestion when the seller replaces the photo or closes the form', async () => {
  let finish: (response: Response) => void = () => undefined
  const request = vi.fn().mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  vi.stubGlobal('fetch', request)
  await start()
  openPhotoDraft()
  fireEvent.click(screen.getByRole('button', { name: 'Fill from photo' }))
  expect(screen.getByRole('button', { name: 'Analyzing photo…' })).toBeDisabled()
  const first = request.mock.calls[0][1].signal as AbortSignal
  fireEvent.change(screen.getByLabelText('Choose photo'), {
    target: { files: [new File(['new'], 'chair.jpg', { type: 'image/jpeg' })] },
  })
  expect(first.aborted).toBe(true)
  await act(() => finish(Response.json(photoDraft)))
  expect(screen.getByLabelText('Item title')).toHaveValue('')
  expect(screen.getByLabelText('Description (optional)')).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: 'Fill from photo' }))
  const second = request.mock.calls[1][1].signal as AbortSignal
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(second.aborted).toBe(true)
})

it('clears previous photo suggestions on replacement and keeps the seller’s edits', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(photoDraft))
    .mockResolvedValueOnce(
      Response.json({
        title: 'Blue jacket',
        category: 'Clothing',
        condition: null,
        item_type: 'jacket',
      }),
    )
  vi.stubGlobal('fetch', request)
  await start()
  openPhotoDraft()
  fireEvent.click(screen.getByRole('button', { name: 'Fill from photo' }))
  await waitFor(() => expect(screen.getByLabelText('Item title')).toHaveValue('Black desk lamp'))
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '35' } })
  fireEvent.change(screen.getByLabelText('Choose photo'), {
    target: { files: [new File(['new photo'], 'jacket.jpg', { type: 'image/jpeg' })] },
  })
  expect(screen.getByLabelText('Item title')).toHaveValue('')
  expect(screen.getByLabelText('Condition')).toHaveValue('Good condition')
  expect(screen.getByLabelText('Description (optional)')).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: 'Fill from photo' }))
  await waitFor(() => expect(screen.getByLabelText('Item title')).toHaveValue('Blue jacket'))
  expect(screen.getByLabelText('Price')).toHaveValue('35')
})

it('prepares a large phone photo as a smaller JPEG before analysis or posting', async () => {
  const bitmap = { width: 4000, height: 3000, close: vi.fn() }
  const decode = vi.fn().mockResolvedValue(bitmap)
  vi.stubGlobal('createImageBitmap', decode)
  const drawImage = vi.fn()
  const context = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
    callback(new Blob(['small jpeg'], { type: 'image/jpeg' }))
  })
  const request = vi.fn().mockResolvedValue(Response.json(photoDraft))
  vi.stubGlobal('fetch', request)
  try {
    await start()
    fireEvent.click(screen.getByRole('button', { name: /Sell an item/ }))
    const photo = new File([new Uint8Array(6 * 1024 * 1024)], 'phone.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Choose photo'), { target: { files: [photo] } })
    expect(screen.getByRole('button', { name: 'Post listing' })).toBeDisabled()
    fireEvent.click(await screen.findByRole('button', { name: 'Fill from photo' }))
    await waitFor(() => expect(screen.getByLabelText('Item title')).toHaveValue('Black desk lamp'))
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 1200)
    expect(bitmap.close).toHaveBeenCalled()
    const prepared = request.mock.calls[0][1].body as File
    expect(prepared.type).toBe('image/jpeg')
    expect(prepared.size).toBeLessThan(photo.size)
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
    await waitFor(() =>
      expect(bucket.upload).toHaveBeenCalledWith(
        expect.stringMatching(/\.jpg$/),
        prepared,
        expect.anything(),
      ),
    )
  } finally {
    context.mockRestore()
    encode.mockRestore()
  }
})
