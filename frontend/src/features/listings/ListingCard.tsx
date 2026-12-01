import type { Listing } from './listing'
import ListingImage from './ListingImage'

type ListingCardProps = {
  listing: Listing
  possibleCourse?: string
  saved: boolean
  onOpenSeller?: (id: string) => void
  onOpen: (listing: Listing) => void
  onToggleFavorite: (id: number) => void
}

export default function ListingCard({
  listing,
  possibleCourse,
  saved,
  onOpen,
  onOpenSeller,
  onToggleFavorite,
}: ListingCardProps) {
  return (
    <article
      className="listing-card"
      onClick={() => onOpen(listing)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onOpen(listing)
      }}
      role="button"
      tabIndex={0}
    >
      <div className="listing-image-wrap">
        <ListingImage src={listing.image} alt={listing.title} />
        <button
          className={saved ? 'favorite-button saved' : 'favorite-button'}
          onClick={(event) => {
            event.stopPropagation()
            onToggleFavorite(listing.id)
          }}
          type="button"
          aria-label={saved ? 'Remove from favorites' : 'Save listing'}
        >
          {saved ? '♥' : '♡'}
        </button>
        <span className="condition-tag">{listing.condition}</span>
      </div>
      <div className="listing-details">
        <div className="price-line">
          <h3>{listing.title}</h3>
          <strong>{listing.price}</strong>
        </div>
        <p className="listing-meta">
          RPI campus <span>·</span> {listing.category.join(', ')}
          {(listing.courseCode || possibleCourse) && (
            <>
              {' '}
              <span>·</span>{' '}
              <span className="course-tag">
                {listing.courseCode
                  ? `For ${listing.courseCode}`
                  : `Possibly for ${possibleCourse}`}
              </span>
            </>
          )}
        </p>
        <p className="seller-line">
          <button
            className="seller-profile-link"
            type="button"
            disabled={!listing.sellerId}
            onClick={(event) => {
              event.stopPropagation()
              if (listing.sellerId) onOpenSeller?.(listing.sellerId)
            }}
          >
            <span className="avatar">{listing.seller[0]}</span> Listed by {listing.seller}
          </button>
        </p>
      </div>
    </article>
  )
}
