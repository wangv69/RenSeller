import FeedbackNotice from '../../components/FeedbackNotice'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { categories, type Listing } from './listing'
import ListingCard from './ListingCard'
import SmartSearchButton from './SmartSearchButton'
import type { SmartFilters } from '../../lib/smartSearch'
import { normalizeCourseCode } from '../../lib/courseCode'
import SchedulePanel from '../schedule/SchedulePanel'
import { courseFor } from './courseMatch'
import './Marketplace.css'

type MarketplaceProps = {
  listings: Listing[]
  loading: boolean
  error: string | null
  search: string
  favorites: number[]
  onSearchChange: (value: string) => void
  onOpenListing: (listing: Listing) => void
  onToggleFavorite: (id: number) => void
  accessToken?: string | null
  searchActionsTarget?: HTMLElement | null
  onOpenSeller?: (id: string) => void
  onRetry: () => void
}

export default function Marketplace({
  listings,
  loading,
  error,
  search,
  favorites,
  onSearchChange,
  onOpenListing,
  onToggleFavorite,
  onRetry,
  accessToken,
  searchActionsTarget,
  onOpenSeller,
}: MarketplaceProps) {
  const [activeCategories, setActiveCategories] = useState<string[]>([])
  const [showFilters, setShowFilters] = useState(false)
  const [condition, setCondition] = useState('All conditions')
  const [maxPrice, setMaxPrice] = useState<number | null>(null)
  const [classCourses, setClassCourses] = useState<string[] | null>(null)
  const listingsSection = useRef<HTMLElement | null>(null)
  function applySmartFilters(filters: SmartFilters) {
    onSearchChange(filters.keywords)
    setActiveCategories(filters.categories)
    setCondition(filters.condition ?? 'All conditions')
    setMaxPrice(filters.max_price)
  }
  const [sort, setSort] = useState('newest')

  function viewItemsForClasses(courseCodes: string[]) {
    setClassCourses(courseCodes)
    listingsSection.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  function toggleCategory(category: string) {
    if (category === 'All listings') {
      setActiveCategories([])
      return
    }
    setActiveCategories((current) =>
      current.includes(category)
        ? current.filter((value) => value !== category)
        : [...current, category],
    )
  }

  const classMatches = classCourses
    ? new Map(listings.map((item) => [item.id, courseFor(item, classCourses, listings)]))
    : null
  const visibleListings = listings
    .filter((listing) => {
      const matchesCategory =
        activeCategories.length === 0 ||
        listing.category.some((category) => activeCategories.includes(category))
      const searchText =
        `${listing.title} ${listing.category.join(' ')} ${listing.courseCode ?? ''}`.toLowerCase()
      const searchedCourse = normalizeCourseCode(search)
      const matchesSearch =
        searchText.includes(search.toLowerCase()) ||
        (searchedCourse !== null && listing.courseCode === searchedCourse)
      return (
        (!listing.status || listing.status === 'active') &&
        (classMatches === null || classMatches.get(listing.id)) &&
        (!listing.moderationStatus || listing.moderationStatus === 'approved') &&
        (maxPrice === null || Number(listing.price.slice(1)) <= maxPrice) &&
        matchesCategory &&
        matchesSearch &&
        (condition === 'All conditions' || listing.condition === condition)
      )
    })
    .sort((a, b) =>
      sort === 'price-asc'
        ? Number(a.price.slice(1)) - Number(b.price.slice(1))
        : sort === 'price-desc'
          ? Number(b.price.slice(1)) - Number(a.price.slice(1))
          : 0,
    )

  return (
    <>
      <div className="page-width">
        {searchActionsTarget &&
          createPortal(
            <SmartSearchButton
              query={search}
              accessToken={accessToken ?? null}
              onResult={applySmartFilters}
            />,
            searchActionsTarget,
          )}
      </div>
      <section className="welcome-band">
        <div className="page-width welcome-content">
          <div>
            <p className="eyebrow">BUILT FOR CAMPUS LIFE</p>
            <h1>
              Find your next <em>good thing.</em>
            </h1>
            <p className="welcome-copy">
              Buy, sell, and trade with people around you. No shipping, no strangers, no hassle.
            </p>
            <div className="trust-row">
              <span>✓ Student-first</span>
              <span>✓ Local pickup</span>
              <span>✓ No listing fees</span>
            </div>
          </div>
        </div>
      </section>

      <SchedulePanel accessToken={accessToken ?? null} onViewItems={viewItemsForClasses} />

      <section className="category-section page-width" aria-label="Browse campus categories">
        <div className="section-heading">
          <div>
            <p className="eyebrow">BROWSE RPI CAMPUS</p>
            <h2>What are you looking for?</h2>
          </div>
          <button
            className="view-all"
            type="button"
            onClick={() => {
              setActiveCategories([])
              onSearchChange('')
              setCondition('All conditions')
              setSort('newest')
              setMaxPrice(null)
              setClassCourses(null)
            }}
          >
            View all listings <span></span>
          </button>
        </div>
        <div className="category-scroller">
          {categories.map((category) => {
            const selected =
              category === 'All listings'
                ? activeCategories.length === 0
                : activeCategories.includes(category)
            return (
              <button
                key={category}
                type="button"
                className={selected ? 'category-chip active' : 'category-chip'}
                aria-pressed={selected}
                onClick={() => toggleCategory(category)}
              >
                {category}
              </button>
            )
          })}
        </div>
      </section>

      <section
        className="listings-section page-width"
        aria-labelledby="listings-title"
        ref={listingsSection}
      >
        <div className="listing-heading">
          <div>
            <h2 id="listings-title">Freshly listed</h2>
            <p>{visibleListings.length} items listed by RPI students</p>
          </div>
          <button
            className="filter-button"
            type="button"
            aria-expanded={showFilters}
            aria-controls="listing-filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            Filter <span></span>
          </button>
        </div>

        {(maxPrice !== null || classCourses !== null) && (
          <div className="active-listing-filters" aria-label="Active listing filters">
            {maxPrice !== null && (
              <span className="active-filter-chip">
                Under ${maxPrice}
                <button
                  type="button"
                  aria-label="Clear price limit"
                  onClick={() => setMaxPrice(null)}
                >
                  &times;
                </button>
              </span>
            )}
            {classCourses !== null && (
              <span className="active-filter-chip">
                Items for your classes: {classCourses.join(', ')}
                <button
                  type="button"
                  aria-label="Clear class filter"
                  onClick={() => setClassCourses(null)}
                >
                  &times;
                </button>
              </span>
            )}
          </div>
        )}
        {showFilters && (
          <div className="listing-filters" id="listing-filters">
            <label>
              Item condition
              <select value={condition} onChange={(event) => setCondition(event.target.value)}>
                {['All conditions', 'New', 'Like new', 'Good condition', 'Fair'].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Sort listings
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="newest">Newest first</option>
                <option value="price-asc">Price: low to high</option>
                <option value="price-desc">Price: high to low</option>
              </select>
            </label>
          </div>
        )}
        {loading ? (
          <FeedbackNotice kind="info">Loading…</FeedbackNotice>
        ) : error ? (
          <FeedbackNotice
            kind="error"
            title="Listings unavailable"
            action={{ label: 'Retry listings', onClick: onRetry }}
          >
            {error}
          </FeedbackNotice>
        ) : visibleListings.length > 0 ? (
          <div className="listing-grid">
            {visibleListings.map((listing) => (
              <ListingCard
                key={listing.id}
                listing={listing}
                possibleCourse={
                  classMatches?.get(listing.id)?.inferred
                    ? classMatches.get(listing.id)?.code
                    : undefined
                }
                onOpenSeller={onOpenSeller}
                saved={favorites.includes(listing.id)}
                onOpen={onOpenListing}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <strong>No listings found</strong>
            <span>Try another search or category.</span>
          </div>
        )}
      </section>
    </>
  )
}
