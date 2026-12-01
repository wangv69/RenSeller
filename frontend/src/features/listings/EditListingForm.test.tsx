import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import EditListingForm from './EditListingForm'
import type { Listing } from './listing'

const { client } = vi.hoisted(() => ({ client: { rpc: vi.fn() } }))
vi.mock('../../lib/supabase', () => ({ supabase: client }))

const listing: Listing = {
  id: 7,
  status: 'active',
  sellerId: 'me',
  title: 'Calc 1 textbook',
  price: '$12.50',
  category: ['Textbooks'],
  image: 'book.png',
  condition: 'Good condition',
  seller: 'Me',
  courseCode: 'MATH-1010',
}

const onClose = vi.fn()
const onSaved = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  client.rpc.mockResolvedValue({ data: 'approved', error: null })
})

function renderForm(overrides: Partial<Listing> = {}) {
  return render(
    <EditListingForm listing={{ ...listing, ...overrides }} onClose={onClose} onSaved={onSaved} />,
  )
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

it('starts from the current listing details', () => {
  renderForm()
  expect(screen.getByRole('dialog', { name: 'Edit your listing' })).toBeInTheDocument()
  expect(screen.getByLabelText('Item title')).toHaveValue('Calc 1 textbook')
  expect(screen.getByLabelText('Price')).toHaveValue('12.50')
  expect(screen.getByLabelText('Condition')).toHaveValue('Good condition')
  expect(screen.getByLabelText(/Course/)).toHaveValue('MATH-1010')
  expect(screen.getByRole('button', { name: 'Textbooks' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Furniture' })).toHaveAttribute('aria-pressed', 'false')
})

it('explains that changing the title or categories means another review', () => {
  renderForm()
  expect(screen.getByText(/title or categories.*reviewed again/i)).toBeInTheDocument()
})

it('saves the edited details through the checked database function', async () => {
  renderForm()
  fireEvent.change(screen.getByLabelText('Item title'), { target: { value: '  Calc 1 book ' } })
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '$9' } })
  fireEvent.change(screen.getByLabelText('Condition'), { target: { value: 'Fair' } })
  fireEvent.change(screen.getByLabelText(/Course/), { target: { value: 'math 1020' } })
  fireEvent.click(screen.getByRole('button', { name: 'Electronics' }))
  save()
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith('approved'))
  expect(client.rpc).toHaveBeenCalledExactlyOnceWith('edit_listing', {
    p_listing_id: 7,
    p_name: 'Calc 1 book',
    p_price: 9,
    p_category: ['Textbooks', 'Electronics'],
    p_condition: 'Fair',
    p_course_code: 'MATH-1020',
  })
})

it('reports when the edit sent the listing back for review', async () => {
  client.rpc.mockResolvedValue({ data: 'pending', error: null })
  renderForm()
  fireEvent.change(screen.getByLabelText('Item title'), { target: { value: 'New title' } })
  save()
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith('pending'))
})

it('hides the course field and sends no course once Textbooks is turned off', async () => {
  renderForm()
  fireEvent.click(screen.getByRole('button', { name: 'Textbooks' }))
  fireEvent.click(screen.getByRole('button', { name: 'Furniture' }))
  expect(screen.queryByLabelText(/Course/)).not.toBeInTheDocument()
  save()
  await waitFor(() => expect(client.rpc).toHaveBeenCalled())
  expect(client.rpc.mock.calls[0][1]).toMatchObject({
    p_category: ['Furniture'],
    p_course_code: null,
  })
})

it.each([
  ['Item title', '   ', 'Enter a title and a valid price.'],
  ['Price', 'abc', 'Enter a title and a valid price.'],
  [/Course/, 'MATH', 'Enter a course code like MATH-1010, or leave it blank.'],
])('does not save when %s is invalid', (label, value, message) => {
  renderForm()
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
  save()
  expect(screen.getByRole('alert')).toHaveTextContent(message)
  expect(client.rpc).not.toHaveBeenCalled()
  expect(onSaved).not.toHaveBeenCalled()
})

it('needs at least one category', () => {
  renderForm()
  fireEvent.click(screen.getByRole('button', { name: 'Textbooks' }))
  save()
  expect(screen.getByRole('alert')).toHaveTextContent('Choose at least one category.')
  expect(client.rpc).not.toHaveBeenCalled()
})

it('shows the error from the database and stays open so the student can fix it', async () => {
  client.rpc.mockResolvedValue({
    data: null,
    error: { message: 'Only active listings can be edited' },
  })
  renderForm()
  save()
  expect(await screen.findByRole('alert')).toHaveTextContent('Only active listings can be edited')
  expect(onSaved).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
})

it('handles a failed request', async () => {
  client.rpc.mockRejectedValue(new Error('offline'))
  renderForm()
  save()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Unable to save changes. Please try again.',
  )
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
})

it('locks the form while saving and ignores a second click', async () => {
  let finish: (value: unknown) => void = () => {}
  client.rpc.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  renderForm()
  save()
  const saving = await screen.findByRole('button', { name: 'Saving…' })
  expect(saving).toBeDisabled()
  expect(screen.getByLabelText('Item title')).toBeDisabled()
  fireEvent.click(saving)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
  finish({ data: 'approved', error: null })
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  expect(client.rpc).toHaveBeenCalledOnce()
})

it('closes from Cancel, the close button and the backdrop, without saving', () => {
  renderForm()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  fireEvent.mouseDown(screen.getByRole('presentation'))
  expect(onClose).toHaveBeenCalledTimes(3)
  expect(client.rpc).not.toHaveBeenCalled()
})

it('cannot be closed while a save is in flight', async () => {
  client.rpc.mockReturnValue(new Promise(() => {}))
  renderForm()
  save()
  await screen.findByRole('button', { name: 'Saving…' })
  fireEvent.mouseDown(screen.getByRole('presentation'))
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  expect(onClose).not.toHaveBeenCalled()
})
