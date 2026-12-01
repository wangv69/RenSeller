import { describe, expect, it } from 'vitest'
import { validateListingFields } from './listingFields'

const valid = { title: '  Calc book ', price: '$12.50', categories: ['Textbooks'], course: '' }

describe('validateListingFields', () => {
  it('cleans up a valid listing', () => {
    expect(validateListingFields(valid)).toEqual({
      fields: { name: 'Calc book', price: 12.5, category: ['Textbooks'], courseCode: null },
    })
  })

  it('keeps categories in the marketplace order, whatever order they were picked in', () => {
    const result = validateListingFields({ ...valid, categories: ['Tickets', 'Electronics'] })
    expect(result).toMatchObject({ fields: { category: ['Electronics', 'Tickets'] } })
  })

  it.each([
    ['math 1010', 'MATH-1010'],
    ['csci1100', 'CSCI-1100'],
  ])('normalizes the course %s for a textbook', (course, expected) => {
    expect(validateListingFields({ ...valid, course })).toMatchObject({
      fields: { courseCode: expected },
    })
  })

  it('drops a course typed earlier when the listing is no longer a textbook', () => {
    expect(
      validateListingFields({ ...valid, categories: ['Furniture'], course: 'MATH-1010' }),
    ).toMatchObject({ fields: { courseCode: null } })
  })

  it.each([
    [{ title: '   ' }, 'Enter a title and a valid price.'],
    [{ price: '' }, 'Enter a title and a valid price.'],
    [{ price: '$' }, 'Enter a title and a valid price.'],
    [{ price: 'abc' }, 'Enter a title and a valid price.'],
    [{ price: '-1' }, 'Enter a title and a valid price.'],
    [{ price: '1000001' }, 'Enter a title and a valid price.'],
    [{ title: 'x'.repeat(201) }, 'Titles can be up to 200 characters.'],
    [{ categories: [] }, 'Choose at least one category.'],
    [{ course: 'MATH' }, 'Enter a course code like MATH-1010, or leave it blank.'],
  ])('rejects %j', (override, message) => {
    expect(validateListingFields({ ...valid, ...override })).toEqual({ error: message })
  })

  it('accepts a free item, a price at the limit, and a title at the limit', () => {
    expect(validateListingFields({ ...valid, price: '0' })).toMatchObject({ fields: { price: 0 } })
    expect(validateListingFields({ ...valid, price: '1000000' })).toMatchObject({
      fields: { price: 1000000 },
    })
    expect(validateListingFields({ ...valid, title: 'x'.repeat(200) })).toHaveProperty('fields')
  })
})
