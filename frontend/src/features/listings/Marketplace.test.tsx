import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import Marketplace from './Marketplace'
import type { Listing } from './listing'
import { extractSchedule } from '../../lib/scheduleUpload'

vi.mock('../../lib/scheduleUpload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/scheduleUpload')>()),
  extractSchedule: vi.fn(),
}))
const extract = vi.mocked(extractSchedule)

function make(id: number, title: string, courseCode: string | null): Listing {
  return {
    id,
    status: 'active',
    sellerId: 'seller',
    title,
    price: '$10',
    category: ['Textbooks'],
    image: 'x.png',
    condition: 'Good condition',
    seller: 'Student',
    courseCode,
  }
}

const listings = [
  make(1, 'Calculus book', 'MATH-1010'),
  make(2, 'Intro CS book', 'CSCI-1100'),
  make(3, 'Desk lamp', null),
  make(4, 'Physics book', 'PHYS-1100'),
  make(5, 'Calculus notes', null),
]

beforeEach(() => {
  extract.mockReset()
})

function renderMarketplace() {
  return render(
    <Marketplace
      listings={listings}
      loading={false}
      error={null}
      search=""
      favorites={[]}
      onSearchChange={vi.fn()}
      onOpenListing={vi.fn()}
      onToggleFavorite={vi.fn()}
      onRetry={vi.fn()}
      accessToken="t"
    />,
  )
}

async function saveCoursesAndViewItems() {
  extract.mockResolvedValue([
    { code: 'MATH-1010', title: null },
    { code: 'CSCI-1100', title: null },
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Upload your schedule' }))
  fireEvent.change(screen.getByLabelText('Schedule file'), {
    target: { files: [new File(['x'], 's.png', { type: 'image/png' })] },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Read my schedule' }))
  await screen.findByText('MATH-1010')
  fireEvent.click(screen.getByRole('button', { name: 'Save courses' }))
  fireEvent.click(screen.getByRole('button', { name: 'View items for your classes' }))
}

const shown = () =>
  screen
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent)
    .sort()

it('shows every listing until the student asks for their classes', () => {
  renderMarketplace()
  expect(shown()).toEqual([
    'Calculus book',
    'Calculus notes',
    'Desk lamp',
    'Intro CS book',
    'Physics book',
  ])
})

it('shows only items tagged with the saved courses and says so', async () => {
  renderMarketplace()
  await saveCoursesAndViewItems()
  expect(shown()).toEqual(['Calculus book', 'Calculus notes', 'Intro CS book'])
  const filters = screen.getByLabelText('Active listing filters')
  expect(filters).toHaveTextContent('Items for your classes: MATH-1010, CSCI-1100')
})

it('scrolls the listings into view when viewing items for classes', async () => {
  const scrollIntoView = vi.fn()
  Element.prototype.scrollIntoView = scrollIntoView
  try {
    renderMarketplace()
    await saveCoursesAndViewItems()
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  } finally {
    // @ts-expect-error jsdom does not define scrollIntoView
    delete Element.prototype.scrollIntoView
  }
})

it('shows all listings again when the class filter is cleared', async () => {
  renderMarketplace()
  await saveCoursesAndViewItems()
  fireEvent.click(
    within(screen.getByLabelText('Active listing filters')).getByRole('button', {
      name: 'Clear class filter',
    }),
  )
  expect(shown()).toHaveLength(5)
  expect(screen.queryByLabelText('Active listing filters')).not.toBeInTheDocument()
})

it('clears the class filter with View all listings', async () => {
  renderMarketplace()
  await saveCoursesAndViewItems()
  fireEvent.click(screen.getByRole('button', { name: /View all listings/ }))
  expect(shown()).toHaveLength(5)
})

it('marks items without a tag that look like a class book as only possibly for that class', async () => {
  renderMarketplace()
  await saveCoursesAndViewItems()
  const notes = screen.getByRole('heading', { name: 'Calculus notes' }).closest('article')!
  expect(notes).toHaveTextContent('Possibly for MATH-1010')
  const book = screen.getByRole('heading', { name: 'Calculus book' }).closest('article')!
  expect(book).toHaveTextContent('For MATH-1010')
  expect(book).not.toHaveTextContent('Possibly')
})
