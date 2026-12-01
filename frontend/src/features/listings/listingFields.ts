import { listingCategories } from './listing'
import { normalizeCourseCode } from '../../lib/courseCode'

export type ListingFieldsInput = {
  title: string
  price: string
  categories: string[]
  course: string
}

export type ListingFields = {
  name: string
  price: number
  category: string[]
  courseCode: string | null
}

const MAX_TITLE_LENGTH = 200
const MAX_PRICE = 1_000_000

// Checks what a seller typed before it is sent. The database enforces the same limits.
export function validateListingFields(
  input: ListingFieldsInput,
): { fields: ListingFields } | { error: string } {
  const name = input.title.trim()
  const priceText = input.price.replace('$', '').trim()
  const price = Number(priceText)
  if (!name || !priceText || !Number.isFinite(price) || price < 0 || price > MAX_PRICE) {
    return { error: 'Enter a title and a valid price.' }
  }
  if (name.length > MAX_TITLE_LENGTH) {
    return { error: `Titles can be up to ${MAX_TITLE_LENGTH} characters.` }
  }

  const category = listingCategories.filter((value) => input.categories.includes(value))
  if (!category.length) return { error: 'Choose at least one category.' }

  // A course only applies to textbooks; store it in one shape so searches can match it.
  let courseCode: string | null = null
  if (category.includes('Textbooks') && input.course.trim()) {
    courseCode = normalizeCourseCode(input.course)
    if (!courseCode) return { error: 'Enter a course code like MATH-1010, or leave it blank.' }
  }
  return { fields: { name, price, category, courseCode } }
}
