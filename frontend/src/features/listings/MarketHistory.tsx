import type { Listing } from './listing'
import { formatPrice, priceValue, summarizeMarket } from './marketStats'

type MarketHistoryProps = {
  listing: Listing
  listings: Listing[]
  onOpenListing?: (listing: Listing) => void
}

// A price this close to the average counts as in line with it.
const IN_LINE_DOLLARS = 0.5

function priceRange(lowest: number, highest: number) {
  return lowest === highest
    ? formatPrice(lowest)
    : `${formatPrice(lowest)} to ${formatPrice(highest)}`
}

function soldDate(soldAt: string | null | undefined) {
  const date = soldAt ? new Date(soldAt) : null
  if (!date || Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function comparison(price: number, average: number) {
  const difference = price - average
  if (Math.abs(difference) < IN_LINE_DOLLARS)
    return 'This listing is in line with the average sold price.'
  return `This listing is ${formatPrice(Math.abs(difference))} ${
    difference < 0 ? 'below' : 'above'
  } the average sold price.`
}

type ItemLineProps = {
  item: Listing
  text: string
  onOpenListing?: (listing: Listing) => void
}

function ItemLine({ item, text, onOpenListing }: ItemLineProps) {
  return (
    <li>
      {onOpenListing ? (
        <button
          className="market-history-link"
          type="button"
          aria-label={`Open ${item.title}`}
          onClick={() => onOpenListing(item)}
        >
          {text}
        </button>
      ) : (
        text
      )}
    </li>
  )
}

export default function MarketHistory({ listing, listings, onOpenListing }: MarketHistoryProps) {
  const { active, sold } = summarizeMarket(listing, listings)
  return (
    <section className="market-history" aria-labelledby={`market-history-${listing.id}`}>
      <h3 id={`market-history-${listing.id}`}>Market for similar items</h3>
      {!active && !sold && <p>No similar items yet. Check back as more are listed and sold.</p>}
      {active && (
        <p>
          {active.count} similar {active.count === 1 ? 'item' : 'items'} listed now:{' '}
          {priceRange(active.lowest, active.highest)}
        </p>
      )}
      {active && (
        <ul className="market-history-sales" aria-label="Similar items for sale">
          {active.items.map((item) => (
            <ItemLine
              key={item.id}
              item={item}
              text={[item.title, item.price, item.condition].join(' · ')}
              onOpenListing={onOpenListing}
            />
          ))}
        </ul>
      )}
      {sold && (
        <>
          <p>
            {sold.count} sold: average {formatPrice(sold.average)}
            {sold.lowest !== sold.highest &&
              `, from ${formatPrice(sold.lowest)} to ${formatPrice(sold.highest)}`}
          </p>
          <p>{comparison(priceValue(listing), sold.average)}</p>
          <ul className="market-history-sales" aria-label="Recent sales">
            {sold.recent.map((sale) => {
              const date = soldDate(sale.soldAt)
              return (
                <ItemLine
                  key={sale.id}
                  item={sale}
                  text={[sale.title, sale.price, sale.condition, date && `Sold ${date}`]
                    .filter(Boolean)
                    .join(' · ')}
                  onOpenListing={onOpenListing}
                />
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
