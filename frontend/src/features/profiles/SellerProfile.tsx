import type { Purchase, SellerProfileProps } from './types'
import { soldLabel } from './soldLabel'
import ListingImage from '../listings/ListingImage'

export default function SellerProfile({
  sellerName,
  listings,
  profile,
  savedListings,
  soldListings = [],
  rating,
}: SellerProfileProps) {
  const purchases: Purchase[] = []
  const fullName = profile?.fullName || sellerName
  const email = profile?.email || 'Not provided'
  const dorm = profile?.dorm || 'Not provided'
  return (
    <section className="profile-page page-width" aria-labelledby="seller-profile-title">
      <div className="profile-page-header">
        <p className="eyebrow">RPI STUDENT</p>
        <h1 id="seller-profile-title">{sellerName}</h1>
        <p className="profile-subtitle">Listings from this RenSeller member.</p>
      </div>
      <div className="profile-content">
        <section className="profile-panel profile-form">
          <div className="profile-panel-heading">
            <div>
              <p className="eyebrow">ACCOUNT DETAILS</p>
              <h2>{fullName}</h2>
            </div>
            <strong>
              ★ {rating ? rating.average.toFixed(1) : 'No ratings'}{' '}
              <span className="history-count">({rating?.count ?? 0} ratings)</span>
              {soldListings.length > 0 && (
                <>
                  {' '}
                  · <span className="history-count">{soldLabel(soldListings.length)}</span>
                </>
              )}
            </strong>
          </div>
          <div className="profile-form-grid">
            <p>
              <strong>RPI email</strong>
              <br />
              {email}
            </p>
            <p>
              <strong>Current dorm</strong>
              <br />
              {dorm}
            </p>
          </div>
        </section>
        <section className="profile-panel">
          <div className="profile-panel-heading">
            <div>
              <p className="eyebrow">PURCHASES</p>
              <h2>Purchase history</h2>
            </div>
            <span className="history-count">
              {purchases.length} {purchases.length === 1 ? 'item' : 'items'}
            </span>
          </div>
          {purchases.length > 0 ? (
            <div className="history-list">
              {purchases.map((purchase) => (
                <article className="history-row" key={purchase.id}>
                  <div>
                    <h3>{purchase.title}</h3>
                    <p>
                      Bought from {purchase.seller} · {purchase.date}
                    </p>
                  </div>
                  <div className="history-price">
                    <strong>{purchase.price}</strong>
                    <span>{purchase.status}</span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="saved-listings-empty">
              <strong>No purchases yet</strong>
              <span>Completed purchases will appear here.</span>
            </div>
          )}
        </section>
        {soldListings.length > 0 && (
          <section className="profile-panel saved-listings-panel">
            <div className="profile-panel-heading">
              <div>
                <p className="eyebrow">SALES</p>
                <h2>Sold listings</h2>
              </div>
              <span className="history-count">{soldListings.length} items</span>
            </div>
            <div className="saved-listings-grid">
              {soldListings.map((listing) => (
                <article className="saved-listing-row" key={listing.id}>
                  <ListingImage src={listing.image} />
                  <div className="saved-listing-details">
                    <h3>{listing.title}</h3>
                    <p>
                      {listing.category} · {listing.condition}
                    </p>
                    <strong>Sold · {listing.price}</strong>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
        <section className="profile-panel saved-listings-panel">
          <div className="profile-panel-heading">
            <div>
              <p className="eyebrow">MARKETPLACE ACTIVITY</p>
              <h2>Listings</h2>
            </div>
            <span className="history-count">
              {listings.length} {listings.length === 1 ? 'item' : 'items'}
            </span>
          </div>
          {listings.length > 0 ? (
            <div className="saved-listings-grid">
              {listings.map((listing) => (
                <article className="saved-listing-row" key={listing.id}>
                  <ListingImage src={listing.image} />
                  <div className="saved-listing-details">
                    <h3>{listing.title}</h3>
                    <p>
                      {listing.category} · {listing.condition}
                    </p>
                    <strong>{listing.price}</strong>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="saved-listings-empty">
              <strong>No active listings</strong>
              <span>This seller has not posted any listings yet.</span>
            </div>
          )}
        </section>
        <section className="profile-panel saved-listings-panel">
          <div className="profile-panel-heading">
            <div>
              <p className="eyebrow">BOOKMARKS</p>
              <h2>Saved listings</h2>
            </div>
            <span className="history-count">{savedListings.length} items</span>
          </div>
          {savedListings.length > 0 ? (
            <div className="history-list">
              {savedListings.map((listing) => (
                <article className="history-row" key={listing.id}>
                  <div>
                    <h3>{listing.title}</h3>
                    <p>
                      {listing.category} · {listing.condition}
                    </p>
                  </div>
                  <strong>{listing.price}</strong>
                </article>
              ))}
            </div>
          ) : (
            <div className="saved-listings-empty">
              <strong>No saved listings</strong>
              <span>Saved listings will appear here.</span>
            </div>
          )}
        </section>
      </div>
    </section>
  )
}
