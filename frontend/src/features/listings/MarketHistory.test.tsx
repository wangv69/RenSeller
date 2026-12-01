import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { Listing } from './listing'
import MarketHistory from './MarketHistory'

let nextId = 100
function make(overrides: Partial<Listing>): Listing {
  return {
    id: nextId++,
    status: 'active',
    sellerId: 'seller',
    title: 'Desk lamp',
    price: '$10',
    category: ['Furniture'],
    image: 'x.png',
    condition: 'Good condition',
    seller: 'Student',
    ...overrides,
  }
}

const subject = make({ id: 1, price: '$12' })

function panel() {
  return screen.getByRole('region', { name: 'Market for similar items' })
}

it('explains when there is nothing similar yet', () => {
  render(<MarketHistory listing={subject} listings={[subject]} />)
  expect(within(panel()).getByText(/No similar items yet/)).toBeInTheDocument()
})

it('shows what similar items are listed for now', () => {
  const listings = [subject, make({ price: '$8' }), make({ price: '$20.50' })]
  render(<MarketHistory listing={subject} listings={listings} />)
  expect(within(panel()).getByText('2 similar items listed now: $8 to $20.50')).toBeInTheDocument()
})

it('lists the similar items for sale with their price and condition', () => {
  const listings = [
    subject,
    make({ title: 'Desk lamp LED', price: '$20.50', condition: 'New' }),
    make({ title: 'Desk lamp', price: '$8' }),
  ]
  render(<MarketHistory listing={subject} listings={listings} />)
  const items = within(
    within(panel()).getByRole('list', { name: 'Similar items for sale' }),
  ).getAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(items[0]).toHaveTextContent('Desk lamp · $8 · Good condition')
  expect(items[1]).toHaveTextContent('Desk lamp LED · $20.50 · New')
})

it('uses singular wording and one price for a single similar listing', () => {
  render(<MarketHistory listing={subject} listings={[subject, make({ price: '$8' })]} />)
  expect(within(panel()).getByText('1 similar item listed now: $8')).toBeInTheDocument()
})

it('shows sales with the average, the range and recent sale dates', () => {
  const listings = [
    subject,
    make({ price: '$10', status: 'sold', soldAt: '2026-11-20T12:00:00Z', condition: 'Fair' }),
    make({ price: '$15', status: 'sold', soldAt: '2026-11-28T12:00:00Z', title: 'Desk lamp LED' }),
  ]
  render(<MarketHistory listing={subject} listings={listings} />)
  expect(within(panel()).getByText('2 sold: average $12.50, from $10 to $15')).toBeInTheDocument()
  const sales = within(within(panel()).getByRole('list', { name: 'Recent sales' })).getAllByRole(
    'listitem',
  )
  expect(sales).toHaveLength(2)
  expect(sales[0]).toHaveTextContent('Desk lamp LED · $15 · Good condition · Sold Nov 28')
  expect(sales[1]).toHaveTextContent('Desk lamp · $10 · Fair · Sold Nov 20')
})

it('leaves out the date when a sale has none', () => {
  const listings = [subject, make({ price: '$10', status: 'sold', soldAt: null })]
  render(<MarketHistory listing={subject} listings={listings} />)
  expect(within(panel()).getByRole('listitem')).toHaveTextContent(
    /^Desk lamp · \$10 · Good condition$/,
  )
})

it.each([
  ['$9', 'This listing is $3.50 below the average sold price.'],
  ['$16', 'This listing is $3.50 above the average sold price.'],
  ['$12.25', 'This listing is in line with the average sold price.'],
])('compares a %s listing with what similar items sold for', (price, sentence) => {
  const item = make({ id: 2, price })
  const listings = [
    item,
    make({ price: '$10', status: 'sold' }),
    make({ price: '$15', status: 'sold' }),
  ]
  render(<MarketHistory listing={item} listings={listings} />)
  expect(within(panel()).getByText(sentence)).toBeInTheDocument()
})

it('does not compare prices when nothing similar has sold', () => {
  render(<MarketHistory listing={subject} listings={[subject, make({ price: '$8' })]} />)
  expect(within(panel()).queryByText(/average sold price/)).not.toBeInTheDocument()
})

it('opens a similar item for sale when it is clicked', () => {
  const lamp = make({ title: 'Desk lamp LED', price: '$8' })
  const onOpenListing = vi.fn()
  render(
    <MarketHistory listing={subject} listings={[subject, lamp]} onOpenListing={onOpenListing} />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Open Desk lamp LED' }))
  expect(onOpenListing).toHaveBeenCalledExactlyOnceWith(lamp)
})

it('opens a recent sale when it is clicked', () => {
  const sale = make({ title: 'Desk lamp', price: '$10', status: 'sold', soldAt: null })
  const onOpenListing = vi.fn()
  render(
    <MarketHistory listing={subject} listings={[subject, sale]} onOpenListing={onOpenListing} />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Open Desk lamp' }))
  expect(onOpenListing).toHaveBeenCalledExactlyOnceWith(sale)
})

it('shows plain text instead of buttons when nothing can be opened', () => {
  render(<MarketHistory listing={subject} listings={[subject, make({ price: '$8' })]} />)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
