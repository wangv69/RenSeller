const CODE = /^([A-Za-z]{3,4})[\s_-]*(\d{4})$/

// A course code in the one shape the app stores and matches, such as MATH-1010; null if it is not one.
export function normalizeCourseCode(raw: string): string | null {
  const match = CODE.exec(raw.trim())
  return match ? `${match[1].toUpperCase()}-${match[2]}` : null
}
