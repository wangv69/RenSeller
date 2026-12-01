import type { Listing } from './listing'

const RECENT_SALES = 5
const LISTED_ITEMS = 5
// Words too common to say two listings are the same kind of item.
const FILLER_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'you',
  'used',
  'new',
  'book',
  'books',
  'textbook',
  'textbooks',
])

export type MarketHistory = {
  active: { count: number; lowest: number; highest: number; items: Listing[] } | null
  sold: {
    count: number
    average: number
    lowest: number
    highest: number
    recent: Listing[]
  } | null
}

export function priceValue(listing: Listing): number {
  return Number(listing.price.replace('$', ''))
}

export function formatPrice(value: number): string {
  return `$${value.toFixed(2).replace(/\.00$/, '')}`
}

function titleWords(title: string): Set<string> {
  // "Calc 1" and "Calc1" are the same item, but "Calc 1" and "Calc 2" are not.
  const words =
    title
      .toLowerCase()
      .replace(/([a-z])\s+(\d)/g, '$1$2')
      .match(/[a-z0-9]+/g) ?? []
  return new Set(words.filter((word) => word.length >= 3 && !FILLER_WORDS.has(word)))
}

function isSimilar(listing: Listing, other: Listing): boolean {
  // Two tagged listings are the same item only for the same course. If either one has no
  // tag, fall back to its title so tagged and untagged copies still find each other.
  if (listing.courseCode && other.courseCode) return other.courseCode === listing.courseCode
  const words = titleWords(listing.title)
  return (
    listing.category.some((category) => other.category.includes(category)) &&
    [...titleWords(other.title)].some((word) => words.has(word))
  )
}

export function similarListings(listing: Listing, all: Listing[]): Listing[] {
  return all.filter((other) => other.id !== listing.id && isSimilar(listing, other))
}

export function summarizeMarket(listing: Listing, all: Listing[]): MarketHistory {
  const comparable = similarListings(listing, all).filter(
    (other) =>
      (!other.moderationStatus || other.moderationStatus === 'approved') &&
      Number.isFinite(priceValue(other)),
  )
  const active = comparable.filter((other) => !other.status || other.status === 'active')
  const sold = comparable.filter((other) => other.status === 'sold')
  const activePrices = active.map(priceValue)
  const soldPrices = sold.map(priceValue)
  return {
    active: active.length
      ? {
          count: active.length,
          lowest: Math.min(...activePrices),
          highest: Math.max(...activePrices),
          items: [...active].sort((a, b) => priceValue(a) - priceValue(b)).slice(0, LISTED_ITEMS),
        }
      : null,
    sold: sold.length
      ? {
          count: sold.length,
          average: soldPrices.reduce((total, price) => total + price, 0) / sold.length,
          lowest: Math.min(...soldPrices),
          highest: Math.max(...soldPrices),
          recent: [...sold]
            .sort((a, b) => (b.soldAt ?? '').localeCompare(a.soldAt ?? ''))
            .slice(0, RECENT_SALES),
        }
      : null,
  }
}
