import type { Listing } from './listing'
import { similarListings } from './marketStats'

export type CourseMatch = { code: string; inferred: boolean }

// Which of the student's courses a listing is for, if any. A seller's tag is trusted. An
// untagged listing is matched by looking like a tagged listing for one of those courses.
export function courseFor(
  listing: Listing,
  classCourses: string[],
  all: Listing[],
): CourseMatch | null {
  if (listing.courseCode) {
    return classCourses.includes(listing.courseCode)
      ? { code: listing.courseCode, inferred: false }
      : null
  }
  for (const code of classCourses) {
    const examples = all.filter((other) => other.courseCode === code)
    if (examples.some((example) => similarListings(listing, [example]).length > 0)) {
      return { code, inferred: true }
    }
  }
  return null
}
