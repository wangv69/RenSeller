import { describe, expect, it } from 'vitest'
import type { Listing } from './listing'
import { formatPrice, similarListings, summarizeMarket } from './marketStats'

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
    courseCode: null,
    ...overrides,
  }
}

describe('similarListings', () => {
  it('matches textbooks for the same course, whatever their titles say', () => {
    const subject = make({
      id: 1,
      title: 'Calculus',
      category: ['Textbooks'],
      courseCode: 'MATH-1010',
    })
    const same = make({ title: 'Stewart 8e', category: ['Textbooks'], courseCode: 'MATH-1010' })
    const other = make({ title: 'Calculus', category: ['Textbooks'], courseCode: 'MATH-1020' })
    expect(similarListings(subject, [subject, same, other])).toEqual([same])
  })

  it('without a course code, requires a shared category and a shared title word', () => {
    const subject = make({ id: 1, title: 'Mini fridge', category: ['Electronics', 'Furniture'] })
    const fridge = make({ title: 'Black MINI-fridge 3.2 cu ft', category: ['Electronics'] })
    const sameCategoryOnly = make({ title: 'Desk lamp', category: ['Furniture'] })
    const sameWordOnly = make({ title: 'Mini fridge', category: ['Clothing'] })
    expect(similarListings(subject, [fridge, sameCategoryOnly, sameWordOnly])).toEqual([fridge])
  })

  it('ignores filler words and very short words when comparing titles', () => {
    const subject = make({ id: 1, title: 'The desk for you', category: ['Furniture'] })
    const filler = make({ title: 'The lamp for me', category: ['Furniture'] })
    expect(similarListings(subject, [filler])).toEqual([])
  })

  it('does not treat every textbook as similar just because of the word textbook', () => {
    const subject = make({ id: 1, title: 'Calc1 textbook (2019)', category: ['Textbooks'] })
    const cs = make({ title: 'CS 1 textbook', category: ['Textbooks'] })
    const books = make({ title: 'Chemistry books', category: ['Textbooks'] })
    expect(similarListings(subject, [cs, books])).toEqual([])
  })

  it('reads Calc1 and Calc 1 as the same item but not Calc 1 and Calc 2', () => {
    const subject = make({ id: 1, title: 'Calc1 textbook (2019)', category: ['Textbooks'] })
    const spaced = make({ title: 'Calc 1 textbook', category: ['Textbooks'] })
    const calcTwo = make({ title: 'calc 2 textbook', category: ['Textbooks'] })
    expect(similarListings(subject, [spaced, calcTwo])).toEqual([spaced])
  })

  it('never includes the listing itself', () => {
    const subject = make({ id: 1, title: 'Desk lamp' })
    expect(similarListings(subject, [subject])).toEqual([])
  })

  it('never mixes listings tagged with different courses', () => {
    const subject = make({
      id: 1,
      title: 'Calc 1',
      category: ['Textbooks'],
      courseCode: 'MATH-1010',
    })
    const other = make({ title: 'Calc 1', category: ['Textbooks'], courseCode: 'MATH-1020' })
    expect(similarListings(subject, [other])).toEqual([])
  })

  it('matches a coded and an uncoded listing by title from either side', () => {
    const coded = make({
      id: 1,
      title: 'Calc 1 textbook',
      category: ['Textbooks'],
      courseCode: 'MATH-1010',
    })
    const uncoded = make({ id: 2, title: 'Calc1 textbook (2019)', category: ['Textbooks'] })
    expect(similarListings(coded, [uncoded])).toEqual([uncoded])
    expect(similarListings(uncoded, [coded])).toEqual([coded])
  })

  it('does not match a coded listing with an unrelated uncoded one', () => {
    const coded = make({ id: 1, title: 'Calc 1', category: ['Textbooks'], courseCode: 'MATH-1010' })
    const unrelated = make({ title: 'Chemistry', category: ['Textbooks'] })
    expect(similarListings(coded, [unrelated])).toEqual([])
    expect(similarListings(unrelated, [coded])).toEqual([])
  })
})

describe('summarizeMarket', () => {
  const subject = make({ id: 1, title: 'Desk lamp', price: '$12' })

  it('reports nothing when there are no similar items', () => {
    expect(summarizeMarket(subject, [subject])).toEqual({ active: null, sold: null })
  })

  it('summarizes what similar items are listed for now', () => {
    const market = summarizeMarket(subject, [
      subject,
      make({ title: 'Desk lamp', price: '$8' }),
      make({ title: 'Desk lamp', price: '$20.50' }),
      make({ title: 'Desk lamp', price: '$15', status: 'reserved' }),
      make({ title: 'Desk lamp', price: '$99', status: 'sold' }),
    ])
    expect(market.active).toMatchObject({ count: 2, lowest: 8, highest: 20.5 })
    // The items themselves, cheapest first.
    expect(market.active?.items.map((item) => item.price)).toEqual(['$8', '$20.50'])
  })

  it('lists at most five similar items for sale, cheapest first', () => {
    const items = [9, 3, 7, 1, 8, 2, 6].map((price) =>
      make({ title: 'Desk lamp', price: `$${price}` }),
    )
    const market = summarizeMarket(subject, items)
    expect(market.active?.count).toBe(7)
    expect(market.active?.items.map((item) => item.price)).toEqual(['$1', '$2', '$3', '$6', '$7'])
  })

  it('summarizes sales with an average, a range and the most recent first', () => {
    const market = summarizeMarket(subject, [
      make({ title: 'Desk lamp', price: '$10', status: 'sold', soldAt: '2026-11-20T12:00:00Z' }),
      make({ title: 'Desk lamp', price: '$15.50', status: 'sold', soldAt: '2026-11-28T12:00:00Z' }),
      make({ title: 'Desk lamp', price: '$6', status: 'sold', soldAt: null }),
    ])
    expect(market.sold).toMatchObject({ count: 3, average: 10.5, lowest: 6, highest: 15.5 })
    expect(market.sold?.recent.map((sale) => sale.price)).toEqual(['$15.50', '$10', '$6'])
  })

  it('shows at most five recent sales', () => {
    const sales = Array.from({ length: 7 }, (_, index) =>
      make({
        title: 'Desk lamp',
        price: `$${index + 1}`,
        status: 'sold',
        soldAt: `2026-11-0${index + 1}T00:00:00Z`,
      }),
    )
    const market = summarizeMarket(subject, sales)
    expect(market.sold?.count).toBe(7)
    expect(market.sold?.recent).toHaveLength(5)
    expect(market.sold?.recent[0].price).toBe('$7')
  })

  it('ignores listings with an unreadable price', () => {
    const market = summarizeMarket(subject, [
      make({ title: 'Desk lamp', price: '$abc', status: 'sold' }),
      make({ title: 'Desk lamp', price: '$abc' }),
    ])
    expect(market).toEqual({ active: null, sold: null })
  })

  it('does not count removed or unapproved listings', () => {
    const market = summarizeMarket(subject, [
      make({ title: 'Desk lamp', price: '$5', moderationStatus: 'removed' }),
      make({ title: 'Desk lamp', price: '$6', moderationStatus: 'pending', status: 'sold' }),
    ])
    expect(market).toEqual({ active: null, sold: null })
  })
})

describe('formatPrice', () => {
  it.each([
    [10, '$10'],
    [10.5, '$10.50'],
    [10.456, '$10.46'],
  ])('formats %s as %s', (value, text) => {
    expect(formatPrice(value)).toBe(text)
  })
})
