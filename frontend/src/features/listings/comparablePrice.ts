import type { Listing } from './listing'
import type { PhotoDraft } from './ListingPhoto'

function words(value: string) {
  return (
    value
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.join(' ') ?? ''
  )
}

export function comparablePrice(listings: Listing[], { item_type, category }: PhotoDraft) {
  const itemType = words(item_type ?? '')
  if (!itemType || !category) return null
  const prices = listings
    .filter(
      (item) =>
        item.status === 'sold' &&
        item.category.includes(category) &&
        ` ${words(item.title)} `.includes(` ${itemType} `),
    )
    .map((item) => Number(item.price.slice(1)))
    .filter((price) => Number.isFinite(price) && price > 0)
    .sort((a, b) => a - b)
  if (prices.length < 2) return null
  const median =
    (prices[Math.floor((prices.length - 1) / 2)] + prices[Math.floor(prices.length / 2)]) / 2
  return { price: median.toFixed(2).replace(/\.00$/, ''), count: prices.length }
}
