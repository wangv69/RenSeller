import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { resetSmokeClient } from './test/smokeClient'

vi.mock('./lib/supabase', async () => {
  const { smokeClient } = await import('./test/smokeClient')
  return { supabase: smokeClient }
})

beforeEach(() => resetSmokeClient())

it('omits the promotional footer and retains shared navigation across pages', async () => {
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('button', { name: 'Manage users' })
  const home = screen.getByRole('link', { name: 'RenSeller home' })
  expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument()
  expect(screen.queryByText('MADE FOR STUDENTS, BY STUDENTS.')).not.toBeInTheDocument()
  for (const view of ['Profile', 'Manage users', 'Moderate listings', 'Review user reports']) {
    if (view === 'Profile') {
      await user.click(screen.getByRole('menuitem', { name: 'View profile' }))
      await screen.findByRole('heading', { name: 'Profile' })
    } else await user.click(screen.getByRole('button', { name: view }))
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument()
    expect(home).toBeInTheDocument()
    await user.click(home)
    await screen.findByRole('heading', { name: 'Freshly listed' })
  }
})

it.each(['Manage users', 'Moderate listings', 'Review user reports'])(
  'opens Profile directly from %s even when the URL already points to Profile',
  async (view) => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('menuitem', { name: 'View profile' }))
    await screen.findByRole('heading', { name: 'Profile' })
    await user.click(screen.getByRole('button', { name: view }))
    expect(screen.queryByRole('heading', { name: 'Profile' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'View profile' }))
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument()
  },
)

it.each(['Manage users', 'Moderate listings', 'Review user reports'])(
  'returns home through the brand link from %s without the back button',
  async (view) => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('link', { name: 'RenSeller home' }))
    await user.click(screen.getByRole('button', { name: view }))
    await user.click(screen.getByRole('link', { name: 'RenSeller home' }))
    expect(await screen.findByRole('heading', { name: 'Freshly listed' })).toBeInTheDocument()
  },
)

it.each(['Manage users', 'Moderate listings', 'Review user reports', 'Profile', 'Seller profile'])(
  'uses the shared brand instead of a redundant back button on %s',
  async (view) => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('menuitem', { name: 'View profile' })
    if (view === 'Profile') {
      await user.click(screen.getByRole('menuitem', { name: 'View profile' }))
      await screen.findByRole('heading', { name: 'Profile' })
    } else if (view === 'Seller profile') {
      const sellers = await screen.findAllByRole('button', { name: /Listed by Demo Seller/ })
      await user.click(sellers[sellers.length - 1])
      await screen.findByRole('region', { name: 'Demo Seller' })
    } else {
      await user.click(await screen.findByRole('button', { name: view }))
    }
    expect(screen.queryByRole('button', { name: /Back to listings/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'RenSeller home' }))
    expect(await screen.findByRole('heading', { name: 'Freshly listed' })).toBeInTheDocument()
  },
)

it('connects a submitted report to the admin queue and prevents reviewing your own report', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByText('Demo calculus book'))
  await user.click(screen.getByRole('button', { name: 'Report user' }))
  await user.click(screen.getByLabelText('Reason for report'))
  await user.paste('Harassment during campus pickup')
  await user.click(screen.getByRole('button', { name: 'Submit report' }))
  await screen.findByText(/Report submitted for admin review/)
  await user.click(screen.getByRole('button', { name: 'Close listing details' }))
  await user.click(screen.getByRole('button', { name: 'Review user reports' }))
  expect(await screen.findByText('Harassment during campus pickup')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Issue strike' })).toBeDisabled()
  await user.click(screen.getByRole('link', { name: 'RenSeller home' }))
  await user.click(screen.getByRole('menuitem', { name: 'View profile' }))
  expect(await screen.findByText('Account strikes: 0 / 3')).toBeInTheDocument()
})

it('keeps multi-category submission, approval, saved listings, and owner deletion connected', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: /Sell an item/ }, { timeout: 5000 }))
  await user.type(screen.getByLabelText('Item title'), 'Demo multi-category bundle')
  await user.type(screen.getByLabelText('Price'), '10')
  const form = within(screen.getByRole('dialog'))
  await user.click(form.getByRole('button', { name: 'Furniture' }))
  await user.click(form.getByRole('button', { name: 'Electronics' }))
  await user.click(form.getByRole('button', { name: 'Textbooks' }))
  await user.click(form.getByRole('button', { name: 'Post listing' }))
  await screen.findByText(/submitted for review/)
  expect(
    screen.queryByRole('heading', { name: 'Demo multi-category bundle' }),
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Moderate listings' }))
  expect(await screen.findByText(/Electronics, Furniture/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Review Demo multi-category bundle' }))
  await user.type(screen.getByLabelText('Moderation reason'), 'Reviewed bundle')
  await user.click(screen.getByRole('button', { name: 'Approve' }))
  await user.click(screen.getByRole('button', { name: 'Confirm approve' }))
  await screen.findByText(/Listing updated/)
  await user.click(screen.getByRole('link', { name: 'RenSeller home' }))
  const heading = await screen.findByRole('heading', { name: 'Demo multi-category bundle' })
  const card = within(heading.closest('article')!)
  await user.click(screen.getByRole('button', { name: 'Furniture' }))
  expect(card.getByText(/Electronics, Furniture/)).toBeInTheDocument()
  await user.click(card.getByRole('button', { name: 'Save listing' }))
  await user.click(heading)
  await user.click(screen.getByRole('button', { name: 'Delete listing' }))
  await user.click(screen.getByRole('button', { name: 'Yes, delete it' }))
  await screen.findByText('Listing deleted.')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('heading', { name: 'Demo multi-category bundle' }),
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('menuitem', { name: 'View profile' }))
  await user.click(await screen.findByRole('button', { name: /Saved listings/ }))
  expect(screen.getByText('No saved listings yet')).toBeInTheDocument()
}, 15000)

it('connects listing details to real messaging, sends a draft, and signs out', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByText('Demo calculus book'))
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: /Message seller/ }),
  )
  const conversation = await screen.findByRole('region', { name: 'Conversation with Demo Seller' })
  await user.click(within(conversation).getByRole('button', { name: 'Is this still available?' }))
  await user.click(within(conversation).getByRole('button', { name: 'Send message' }))
  expect(
    await within(screen.getByRole('log')).findByText('Is this still available?'),
  ).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Message about pickup' })).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Close messages' }))
  await user.click(screen.getByRole('menuitem', { name: 'Sign out' }))
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Moderate listings' })).not.toBeInTheDocument()
})

it('connects marketplace favorites to profile saved listings and removes them', async () => {
  const user = userEvent.setup()
  render(<App />)
  await screen.findByText('Demo calculus book')
  await user.click(screen.getAllByRole('button', { name: 'Save listing' })[0])
  await user.click(screen.getByRole('menuitem', { name: 'View profile' }))
  await user.click(await screen.findByRole('button', { name: /Saved listings/ }))
  expect(screen.getByRole('heading', { name: 'Demo desk lamp' })).toBeInTheDocument()
  await user.click(
    screen.getByRole('button', { name: 'Remove Demo desk lamp from saved listings' }),
  )
  expect(screen.getByText('No saved listings yet')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Browse listings/ }))
  expect(await screen.findByRole('heading', { name: 'Freshly listed' })).toBeInTheDocument()
})

it('submits a pending listing and publishes it only after admin approval', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: /Sell an item/ }))
  await user.type(screen.getByLabelText('Item title'), 'Demo notebook')
  await user.type(screen.getByLabelText('Price'), '0')
  await user.click(screen.getByRole('button', { name: 'Post listing' }))
  await screen.findByText(/submitted for review/)
  expect(screen.queryByRole('heading', { name: 'Demo notebook' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Moderate listings' }))
  await user.click(await screen.findByRole('button', { name: 'Review Demo notebook' }))
  await user.type(screen.getByLabelText('Moderation reason'), 'Reviewed demo listing')
  await user.click(screen.getByRole('button', { name: 'Approve' }))
  await user.click(screen.getByRole('button', { name: 'Confirm approve' }))
  await screen.findByText(/Listing updated/)
  await user.click(screen.getByRole('link', { name: 'RenSeller home' }))
  expect(await screen.findByRole('heading', { name: 'Demo notebook' })).toBeInTheDocument()
})

it('keeps moderation unavailable to regular accounts throughout navigation', async () => {
  resetSmokeClient('user')
  const user = userEvent.setup()
  render(<App />)
  await screen.findByText('Demo calculus book')
  expect(screen.queryByRole('button', { name: 'Moderate listings' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('menuitem', { name: 'View profile' }))
  await waitFor(() => expect(screen.getByText('Account group: User')).toBeInTheDocument())
  expect(screen.queryByRole('button', { name: 'Moderate listings' })).not.toBeInTheDocument()
})

it('returns to the home page when signing out from the profile page', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('menuitem', { name: 'View profile' }))
  await screen.findByRole('heading', { name: 'Profile' })
  await user.click(screen.getByRole('menuitem', { name: 'Sign out' }))
  expect(await screen.findByRole('heading', { name: 'Freshly listed' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Profile' })).not.toBeInTheDocument()
  expect(window.location.hash).toBe('#top')
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
})

it.each(['Manage users', 'Moderate listings', 'Review user reports'])(
  'returns to the home page when signing out from %s',
  async (view) => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: view }))
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Freshly listed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: view })).not.toBeInTheDocument()
  },
)
