import { expect, it, vi } from 'vitest'
import { toListing, type ListingRow } from './listing'

vi.mock('../../lib/supabase', () => ({ supabase: null }))

it.each([
  ['Textbooks', ['Textbooks']],
  [' Textbooks ', ['Textbooks']],
  [
    ['Textbooks', 'Furniture'],
    ['Textbooks', 'Furniture'],
  ],
  ['{"Textbooks",Furniture}', ['Textbooks', 'Furniture']],
  ['["Textbooks","Furniture"]', ['Textbooks', 'Furniture']],
  [null, []],
  [undefined, []],
  ['', []],
  ['   ', []],
  [[], []],
  [42, []],
  [{ category: 'Textbooks' }, []],
  [
    ['Textbooks', null, 42, ' ', ' Furniture ', 'Textbooks'],
    ['Textbooks', 'Furniture'],
  ],
  ['[broken]', []],
  ['{}', []],
])('maps category input %j to readable categories', (category, expected) => {
  const mapped = toListing({
    id: 1,
    name: 'Book',
    price: 0,
    category: category as ListingRow['category'],
    condition: 'New',
    image_path: null,
    seller_id: 'owner',
  })
  expect(mapped.category).toEqual(expected)
})

it('keeps the sale time of a sold listing', () => {
  const base = { id: 1, name: 'Book', price: 5, condition: 'New', image_path: null, seller_id: 'a' }
  expect(
    toListing({ ...base, category: 'Textbooks', status: 'sold', sold_at: '2026-11-28T12:00:00Z' })
      .soldAt,
  ).toBe('2026-11-28T12:00:00Z')
  expect(toListing({ ...base, category: 'Textbooks' }).soldAt).toBeNull()
})
