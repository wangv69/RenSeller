import type { Listing } from './listing'
import ListingImage from './ListingImage'
import DeleteListingButton from './DeleteListingButton'
import ReportUserButton from '../reports/ReportUserButton'
import MarketHistory from './MarketHistory'
import EditListingForm from './EditListingForm'
import { useState } from 'react'

type ListingDetailsProps = {
  listing: Listing
  listings?: Listing[]
  onOpenListing?: (listing: Listing) => void
  saved: boolean
  canMessage: boolean
  currentUserId: string | null
  onBuy?: (listing: Listing) => void
  onDeleted: (id: number, notice: string) => void
  onEdited?: (notice: string) => void
  onClose: () => void
  onToggleFavorite: (id: number) => void
  onMessage: (sellerId: string) => void
}

export default function ListingDetails({
  listing,
  listings = [],
  onOpenListing,
  saved,
  canMessage,
  currentUserId,
  onDeleted,
  onEdited,
  onBuy,
  onClose,
  onToggleFavorite,
  onMessage,
}: ListingDetailsProps) {
  const [editing, setEditing] = useState(false)

  function handleEdited(moderationStatus: string) {
    setEditing(false)
    onEdited?.(
      moderationStatus === 'pending'
        ? 'Listing updated. It changed what reviewers check, so it will be reviewed again before it shows publicly.'
        : 'Listing updated.',
    )
  }

  return (
    <>
      <div
        className="modal-backdrop"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        <div
          className="listing-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="listing-title"
        >
          <button
            className="modal-close"
            onClick={onClose}
            type="button"
            aria-label="Close listing details"
          >
            ×
          </button>
          <div className="listing-modal-image">
            <ListingImage src={listing.image} alt={listing.title} />
            <span className="condition-tag">{listing.condition}</span>
          </div>
          <div className="listing-modal-content">
            <div className="listing-modal-heading">
              <div>
                <p className="eyebrow">{listing.category.join(', ')}</p>
                <h2 id="listing-title">{listing.title}</h2>
              </div>
              <strong>{listing.price}</strong>
            </div>
            <p className="listing-modal-meta">
              RPI campus <span>·</span> Listed by {listing.seller}
            </p>
            {listing.courseCode && (
              <p className="listing-modal-meta">Course: {listing.courseCode}</p>
            )}
            {listing.description && <p className="listing-description">{listing.description}</p>}
            <p className="modal-copy">
              A campus pickup listing in {listing.condition.toLowerCase()}. Message the seller to
              ask a question or arrange a convenient meeting time.
            </p>
            <MarketHistory listing={listing} listings={listings} onOpenListing={onOpenListing} />
            {listing.sellerId && (
              <ReportUserButton
                key={`${currentUserId}:${listing.sellerId}`}
                userId={currentUserId}
                targetId={listing.sellerId}
              />
            )}
            <div className="listing-modal-actions">
              {currentUserId &&
                listing.sellerId &&
                currentUserId !== listing.sellerId &&
                (!listing.status || listing.status === 'active') &&
                onBuy && (
                  <button className="sell-button" type="button" onClick={() => onBuy(listing)}>
                    Buy item
                  </button>
                )}
              {currentUserId &&
                currentUserId === listing.sellerId &&
                (!listing.status || listing.status === 'active') && (
                  <button className="filter-button" type="button" onClick={() => setEditing(true)}>
                    Edit listing
                  </button>
                )}
              {currentUserId &&
                currentUserId === listing.sellerId &&
                (!listing.status || listing.status === 'active') && (
                  <DeleteListingButton
                    key={`${listing.id}:${currentUserId}`}
                    listingId={listing.id}
                    userId={currentUserId}
                    onDeleted={onDeleted}
                  />
                )}
              <button
                className="favorite-detail-button"
                type="button"
                onClick={() => onToggleFavorite(listing.id)}
              >
                {saved ? '♥ Saved' : '♡ Save listing'}
              </button>
              <button
                className="sell-button"
                type="button"
                onClick={() => {
                  if (listing.sellerId) onMessage(listing.sellerId)
                }}
                disabled={!canMessage || !listing.sellerId}
                title={
                  canMessage
                    ? 'Open your conversation with this seller'
                    : 'Sign in to contact this seller'
                }
              >
                Message seller <span>→</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      {editing && (
        <EditListingForm
          listing={listing}
          onClose={() => setEditing(false)}
          onSaved={handleEdited}
        />
      )}
    </>
  )
}
