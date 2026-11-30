import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import Profile, { SellerProfile } from './Profile'

const { client, bucket } = vi.hoisted(() => {
  const bucket = { upload: vi.fn(), getPublicUrl: vi.fn() }
  return {
    bucket,
    client: { auth: { getUser: vi.fn(), updateUser: vi.fn() }, storage: { from: vi.fn() } },
  }
})
vi.mock('./lib/supabase', () => ({ supabase: client }))

const listing = {
  id: 1,
  title: 'Desk lamp',
  price: '$5',
  category: ['Furniture'],
  image: 'lamp.png',
  condition: 'Good',
  seller: 'Test Student',
}

beforeEach(() => {
  vi.resetAllMocks()
  client.auth.getUser.mockResolvedValue({
    data: {
      user: { id: 'user-1', email: 'test@rpi.edu', user_metadata: { full_name: 'Test Student' } },
    },
    error: null,
  })
  client.auth.updateUser.mockResolvedValue({ error: null })
  client.storage.from.mockReturnValue(bucket)
  bucket.upload.mockResolvedValue({ error: null })
  bucket.getPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn.test/avatar.png' } })
})

it('hides the demo wallet when checkout uses pay at pickup', async () => {
  render(
    <Profile onBack={vi.fn()} onToggleSaved={vi.fn()} savedListings={[]} walletBalance={null} />,
  )
  await screen.findByRole('heading', { name: 'Profile' })
  expect(screen.queryByText('Demo wallet balance')).not.toBeInTheDocument()
})

it('shows posted listings and excludes saved listings from history', async () => {
  const onDeleteListing = vi.fn()
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={onDeleteListing}
      savedListings={[listing]}
      postedListings={[{ ...listing, id: 2, title: 'My textbook' }]}
    />,
  )
  await screen.findByRole('heading', { name: 'Profile' })
  fireEvent.click(screen.getByRole('button', { name: 'Purchase & listing history' }))
  expect(screen.getByText('My textbook')).toBeInTheDocument()
  expect(screen.queryByText('Desk lamp')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  expect(onDeleteListing).toHaveBeenCalledWith(
    expect.objectContaining({ title: 'My textbook', id: 2 }),
  )
})

it('does not offer delete for reserved or sold listings', async () => {
  const reserved = { ...listing, id: 2, title: 'Reserved book', status: 'reserved' as const }
  const sold = { ...listing, id: 3, title: 'Sold lamp', status: 'sold' as const }
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[reserved, sold]}
    />,
  )
  await screen.findByRole('heading', { name: 'Profile' })
  fireEvent.click(screen.getByRole('button', { name: 'Purchase & listing history' }))
  expect(screen.getByText('Reserved')).toBeInTheDocument()
  expect(screen.getByText('Sold')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
})

it('loads details and saves profile information', async () => {
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
    />,
  )
  expect(await screen.findByLabelText('Full name')).toHaveValue('Test Student')
  fireEvent.change(screen.getByLabelText('Current dorm'), { target: { value: 'Bray Hall' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Profile information saved')
  expect(client.auth.updateUser).toHaveBeenCalledWith(
    expect.objectContaining({ data: { full_name: 'Test Student', dorm: 'Bray Hall' } }),
  )
})

it('validates and updates password', async () => {
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
    />,
  )
  await screen.findByLabelText('New password')
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } })
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'short' } })
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
  expect(await screen.findByRole('status')).toHaveTextContent('at least 6 characters')
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'secret123' } })
  fireEvent.change(screen.getByLabelText('Confirm new password'), {
    target: { value: 'secret123' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Password updated')
})

it('shows saved listings and removes one', async () => {
  const onToggleSaved = vi.fn()
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={onToggleSaved}
      onDeleteListing={vi.fn()}
      savedListings={[listing]}
      postedListings={[]}
    />,
  )
  await screen.findByRole('heading', { name: 'Profile' })
  fireEvent.click(screen.getByRole('button', { name: /Saved listings/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove Desk lamp from saved listings' }))
  expect(onToggleSaved).toHaveBeenCalledWith(1)
})

it('shows purchases from Supabase data', async () => {
  const purchases = [
    {
      id: '9',
      title: 'Calculus book',
      seller: 'Alex Student',
      date: 'November 1, 2026',
      price: '$35',
      status: 'Completed',
    },
  ]
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
      purchases={purchases}
    />,
  )
  await screen.findByRole('heading', { name: 'Profile' })
  fireEvent.click(screen.getByRole('button', { name: 'Purchase & listing history' }))
  expect(screen.getByText('Calculus book')).toBeInTheDocument()
  expect(screen.getByText(/Bought from Alex Student/)).toBeInTheDocument()
})

it('uploads a profile picture', async () => {
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
    />,
  )
  await screen.findByLabelText('Change picture')
  const file = new File(['image'], 'avatar.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('Change picture'), { target: { files: [file] } })
  expect(await screen.findByRole('status')).toHaveTextContent('Profile picture updated')
  expect(bucket.upload).toHaveBeenCalled()
})

it('renders a read-only seller profile without redundant back navigation', () => {
  render(
    <SellerProfile
      sellerName="Jordan Student"
      listings={[listing]}
      profile={{ fullName: 'Jordan Student', email: 'jordan@rpi.edu', dorm: 'Bray Hall' }}
      savedListings={[]}
    />,
  )
  expect(screen.getAllByRole('heading', { name: 'Jordan Student' }).length).toBeGreaterThan(0)
  expect(screen.getByText('jordan@rpi.edu')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Back to listings/ })).not.toBeInTheDocument()
})

it('validates the RPI email and password mismatch', async () => {
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
    />,
  )
  await screen.findByLabelText('RPI email')
  fireEvent.change(screen.getByLabelText('RPI email'), { target: { value: 'test@gmail.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('status')).toHaveTextContent('RPI email address')

  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'secret123' } })
  fireEvent.change(screen.getByLabelText('Confirm new password'), {
    target: { value: 'different123' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Passwords do not match')
})

it('reports profile save and password update failures', async () => {
  client.auth.updateUser.mockResolvedValue({ error: { message: 'Update failed' } })
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
    />,
  )
  await screen.findByRole('button', { name: 'Save changes' })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Update failed')
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'secret123' } })
  fireEvent.change(screen.getByLabelText('Confirm new password'), {
    target: { value: 'secret123' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Update failed')
})

it('shows empty history and saved states', async () => {
  const onBack = vi.fn()
  render(
    <Profile
      onBack={onBack}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
    />,
  )
  await screen.findByRole('heading', { name: 'Profile' })
  fireEvent.click(screen.getByRole('button', { name: 'Purchase & listing history' }))
  expect(screen.getByText('No purchases yet')).toBeInTheDocument()
  expect(screen.getByText('No listings posted yet')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Saved listings/ }))
  expect(screen.getByText('No saved listings yet')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Browse listings/ }))
  expect(onBack).toHaveBeenCalledOnce()
})

it('asks signed-out users to sign in', async () => {
  client.auth.getUser.mockResolvedValue({ data: { user: null }, error: null })
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
    />,
  )
  expect(await screen.findByRole('status')).toHaveTextContent('Please sign in')
})

it('shows wallet balance and confirms or cancels pending purchases', async () => {
  const onConfirmReceived = vi.fn()
  const onCancelPurchase = vi.fn()
  const onRateSeller = vi.fn()
  const pending = [
    {
      id: 'tx-1',
      listingId: 2,
      title: 'Desk lamp',
      seller: 'Jordan Student',
      sellerId: 'seller-1',
      amount: '$12',
    },
  ]
  render(
    <Profile
      onBack={vi.fn()}
      onToggleSaved={vi.fn()}
      onDeleteListing={vi.fn()}
      savedListings={[]}
      postedListings={[]}
      walletBalance={488}
      pendingTransactions={pending}
      onConfirmReceived={onConfirmReceived}
      onCancelPurchase={onCancelPurchase}
      onRateSeller={onRateSeller}
    />,
  )
  await screen.findByRole('heading', { name: 'Profile' })
  expect(screen.getByText('$488')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Purchase & listing history' }))
  expect(screen.getByText('Desk lamp')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm received' }))
  expect(onConfirmReceived).toHaveBeenCalledWith('tx-1')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel purchase' }))
  expect(onCancelPurchase).toHaveBeenCalledWith('tx-1')
  fireEvent.click(screen.getByRole('button', { name: 'Rate seller 5 stars' }))
  expect(onRateSeller).toHaveBeenCalledWith('tx-1', 'seller-1', 5)
})
