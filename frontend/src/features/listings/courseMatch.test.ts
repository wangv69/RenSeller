import { describe, expect, it } from 'vitest'
import type { Listing } from './listing'
import { courseFor } from './courseMatch'

let nextId = 100
function make(overrides: Partial<Listing>): Listing {
  return {
    id: nextId++,
    status: 'active',
    sellerId: 'seller',
    title: 'Desk lamp',
    price: '$10',
    category: ['Textbooks'],
    image: 'x.png',
    condition: 'Good condition',
    seller: 'Student',
    courseCode: null,
    ...overrides,
  }
}

const tagged = make({ title: 'Calc 1 textbook', courseCode: 'MATH-1010' })
const other = make({ title: 'Physics textbook', courseCode: 'PHYS-1100' })

describe('courseFor', () => {
  it('uses the seller tag when it is one of the classes', () => {
    expect(courseFor(tagged, ['MATH-1010'], [tagged])).toEqual({
      code: 'MATH-1010',
      inferred: false,
    })
  })

  it('ignores a listing tagged for a different course, even if its title looks similar', () => {
    const lookalike = make({ title: 'Calc 1 notes', courseCode: 'MATH-2000' })
    expect(courseFor(lookalike, ['MATH-1010'], [tagged, lookalike])).toBeNull()
  })

  it('infers the course of an untagged listing that looks like a tagged one', () => {
    const untagged = make({ title: 'Calc1 textbook (2019)' })
    expect(courseFor(untagged, ['MATH-1010'], [tagged, untagged])).toEqual({
      code: 'MATH-1010',
      inferred: true,
    })
  })

  it('does not infer from tagged listings for courses the student is not taking', () => {
    const untagged = make({ title: 'Physics textbook 2019' })
    expect(courseFor(untagged, ['MATH-1010'], [tagged, other, untagged])).toBeNull()
  })

  it('does not match an unrelated untagged listing', () => {
    const lamp = make({ title: 'Desk lamp', category: ['Furniture'] })
    expect(courseFor(lamp, ['MATH-1010'], [tagged, lamp])).toBeNull()
  })

  it('learns from sold tagged listings too', () => {
    const sold = make({ title: 'Calc 1 textbook', courseCode: 'MATH-1010', status: 'sold' })
    const untagged = make({ title: 'Calc1 textbook (2019)' })
    expect(courseFor(untagged, ['MATH-1010'], [sold, untagged])?.code).toBe('MATH-1010')
  })

  it('names the first of the student classes that matches', () => {
    const second = make({ title: 'Calc 1 textbook', courseCode: 'MATH-1020' })
    const untagged = make({ title: 'Calc1 textbook (2019)' })
    expect(courseFor(untagged, ['MATH-1020', 'MATH-1010'], [tagged, second, untagged])?.code).toBe(
      'MATH-1020',
    )
  })
})
