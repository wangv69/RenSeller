import FeedbackNotice from './components/FeedbackNotice'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import Messages from './Messages'
import './App.css'
import Auth from './Auth'
import Profile, { SellerProfile } from './Profile'
import { useMarketplaceAccount } from './features/listings/useMarketplaceAccount'
import { useListingChanges } from './features/listings/useListingChanges'
import PurchaseDialog from './features/listings/PurchaseDialog'
import RatingDialog from './features/listings/RatingDialog'
import Moderation from './Moderation'
import Users from './Users'
import ReportReview from './features/reports/ReportReview'
import { type Listing } from './features/listings/listing'
import SellListingForm from './features/listings/SellListingForm'
import Marketplace from './features/listings/Marketplace'
import MarketplacePaymentSettings from './features/listings/MarketplacePaymentSettings'
import ListingDetails from './features/listings/ListingDetails'
import { useListings } from './features/listings/useListings'

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [showMessages, setShowMessages] = useState(false)
  const [messageRecipientId, setMessageRecipientId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [searchActionsTarget, setSearchActionsTarget] = useState<HTMLDivElement | null>(null)
  const [purchaseListing, setPurchaseListing] = useState<Listing | null>(null)
  const [selectedSellerId, setSelectedSellerId] = useState<string | null>(null)
  const [showSellForm, setShowSellForm] = useState(false)
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null)
  const [showModeration, setShowModeration] = useState(false)
  const [showUsers, setShowUsers] = useState(false)
  const [showReports, setShowReports] = useState(false)
  const [listingNotice, setListingNotice] = useState('')
  const { listings, setListings, loading, error, reload } = useListings(session?.user.id ?? null)
  const account = useMarketplaceAccount(session?.user.id ?? null, listings, reload)
  const { favorites, setFavorites, toggleFavorite } = account
  useListingChanges({
    onInserted: reload,
    onUpdated: reload,
    onDeleted: (id) => {
      setListings((current) => current.filter((listing) => listing.id !== id))
      setSelectedListing((current) => (current?.id === id ? null : current))
      setPurchaseListing((current) => (current?.id === id ? null : current))
    },
  })
  const [currentPage, setCurrentPage] = useState<'home' | 'profile'>(
    window.location.hash === '#profile' ? 'profile' : 'home',
  )
  const showMainPage = useCallback((page: 'home' | 'profile') => {
    setCurrentPage(page)
    setShowUsers(false)
    setShowModeration(false)
    setShowReports(false)
    setSelectedSellerId(null)
    setSelectedListing(null)
    setPurchaseListing(null)
    setShowSellForm(false)
    setShowMessages(false)
    setMessageRecipientId(null)
    setListingNotice('')
    if (page === 'home') setSearch('')
  }, [])

  const hadSession = useRef(false)
  const handleSessionChange = useCallback(
    (nextSession: Session | null) => {
      setSession(nextSession)
      // Auth reports "no session" while it is still loading, so only react to a real sign-out.
      const signedOut = !nextSession && hadSession.current
      hadSession.current = nextSession !== null
      if (!nextSession) {
        setPurchaseListing(null)
        setSelectedListing(null)
        setShowMessages(false)
        setShowSellForm(false)
        setMessageRecipientId(null)
      }
      if (signedOut) {
        showMainPage('home')
        window.location.hash = 'top'
      }
      if (nextSession?.user.app_metadata?.group !== 'admin') {
        setShowModeration(false)
        setShowUsers(false)
        setShowReports(false)
      }
    },
    [showMainPage],
  )
  useEffect(() => {
    function handleHashChange() {
      const hash = window.location.hash
      showMainPage(hash === '#profile' ? 'profile' : 'home')
    }

    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [showMainPage])

  function openProfile() {
    showMainPage('profile')
    window.location.hash = 'profile'
  }

  function returnHome() {
    showMainPage('home')
    window.location.hash = 'top'
  }

  function closeListingDetails() {
    setSelectedListing(null)
  }

  async function confirmPurchase() {
    if (purchaseListing && (await account.purchase(purchaseListing))) {
      setPurchaseListing(null)
      setSelectedListing(null)
    }
  }

  function rateSeller(rating: number) {
    const transaction = account.ratingTransaction
    if (transaction) void account.rateSeller(transaction.id, transaction.sellerId, rating)
  }

  function handleListingDeleted(id: number, notice: string) {
    setListings((current) => current.filter((listing) => listing.id !== id))
    setFavorites((current) => current.filter((favorite) => favorite !== id))
    setSelectedListing(null)
    setListingNotice(notice)
  }

  function handleListingEdited(notice: string) {
    reload()
    setSelectedListing(null)
    setListingNotice(notice)
  }

  function messageSeller(sellerId: string) {
    if (!session) return
    setSelectedListing(null)
    setMessageRecipientId(sellerId)
    setShowMessages(true)
  }

  function openReports() {
    setShowReports(true)
    setShowUsers(false)
    setShowModeration(false)
    setSelectedListing(null)
  }

  return (
    <div className="app-shell" id="top">
      <header className="site-header">
        <div className="header-top page-width">
          <a className="wordmark" href="#top" aria-label="RenSeller home" onClick={returnHome}>
            <span>REN</span>SELLER
          </a>
          <p className="campus-note">THE RPI STUDENT MARKETPLACE</p>
          <nav className="account-nav" aria-label="Account navigation">
            {session?.user.app_metadata?.group === 'admin' && (
              <button className="text-button" type="button" onClick={openReports}>
                Review user reports
              </button>
            )}
            {session?.user.app_metadata?.group === 'admin' && (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setShowUsers(true)
                  setShowReports(false)
                  setShowModeration(false)
                  setSelectedListing(null)
                }}
              >
                Manage users
              </button>
            )}
            {session?.user.app_metadata?.group === 'admin' && (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setSelectedListing(null)
                  setShowModeration(true)
                  setShowReports(false)
                  setShowUsers(false)
                }}
              >
                Moderate listings
              </button>
            )}
            {session && (
              <button
                className="text-button messages-nav-button"
                type="button"
                onClick={() => setShowMessages(true)}
              >
                Messages
              </button>
            )}
            <Auth onSessionChange={handleSessionChange} onProfileOpen={openProfile} />
            {session && (
              <button className="sell-button" type="button" onClick={() => setShowSellForm(true)}>
                Sell an item <span>+</span>
              </button>
            )}
          </nav>
        </div>
        <div className="search-row page-width">
          <label className="search-box">
            <span className="search-icon" aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search for anything"
              aria-label="Search listings"
            />
            {search && (
              <button
                type="button"
                className="clear-search"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </label>
          <button className="search-button" type="button" aria-label="Submit search">
            Search
          </button>
          <div className="smart-search-actions" ref={setSearchActionsTarget} />
        </div>
      </header>

      <main id="main-content">
        {account.error && !purchaseListing && (
          <div className="page-width">
            <FeedbackNotice kind="error">{account.error}</FeedbackNotice>
          </div>
        )}
        {account.notice && (
          <div className="page-width">
            <FeedbackNotice kind="success">{account.notice}</FeedbackNotice>
          </div>
        )}
        {listingNotice && (
          <div className="page-width">
            <FeedbackNotice kind="success">{listingNotice}</FeedbackNotice>
          </div>
        )}
        {showReports && session?.user.app_metadata?.group === 'admin' ? (
          <ReportReview key={session.user.id} userId={session.user.id} />
        ) : showUsers && session?.user.app_metadata?.group === 'admin' ? (
          <Users key={session.user.id} userId={session.user.id} />
        ) : showModeration && session?.user.app_metadata?.group === 'admin' ? (
          <Moderation
            key={session.user.id}
            onModerated={(id) => {
              setListings((current) => current.filter((listing) => listing.id !== id))
              setFavorites((current) => current.filter((favorite) => favorite !== id))
              setSelectedListing(null)
              reload()
            }}
          />
        ) : selectedSellerId ? (
          <SellerProfile
            sellerName={
              listings.find((listing) => listing.sellerId === selectedSellerId)?.seller ??
              'RPI student'
            }
            listings={listings.filter(
              (listing) =>
                listing.sellerId === selectedSellerId &&
                listing.status !== 'sold' &&
                listing.status !== 'reserved' &&
                listing.moderationStatus === 'approved',
            )}
            soldListings={listings.filter(
              (listing) => listing.sellerId === selectedSellerId && listing.status === 'sold',
            )}
            rating={account.ratings[selectedSellerId]}
            savedListings={
              selectedSellerId === session?.user.id
                ? listings.filter((listing) => favorites.includes(listing.id))
                : []
            }
          />
        ) : currentPage === 'profile' ? (
          <Profile
            userId={session?.user.id}
            onBack={returnHome}
            savedListings={listings.filter((listing) => favorites.includes(listing.id))}
            onToggleSaved={toggleFavorite}
            postedListings={listings.filter((listing) => listing.sellerId === session?.user.id)}
            soldCount={
              listings.filter(
                (listing) => listing.sellerId === session?.user.id && listing.status === 'sold',
              ).length
            }
            onDeleteListing={(listing) => {
              const original = listings.find((item) => item.id === listing.id)
              if (original) setSelectedListing(original)
            }}
            purchases={account.purchases}
            walletBalance={account.fakeMoneyEnabled ? account.walletBalance : null}
            marketplaceSettings={
              session?.user.app_metadata?.group === 'admin' && (
                <MarketplacePaymentSettings
                  key={session.user.id}
                  enabled={account.fakeMoneyEnabled}
                  onChange={account.updatePaymentSetting}
                />
              )
            }
            pendingTransactions={account.pendingTransactions}
            onConfirmReceived={account.confirmReceived}
            onCancelPurchase={account.cancelPurchase}
            onRateSeller={account.rateSeller}
            rating={session ? account.ratings[session.user.id] : undefined}
          />
        ) : (
          <Marketplace
            listings={listings}
            loading={loading}
            error={error}
            search={search}
            favorites={favorites}
            onSearchChange={setSearch}
            onOpenListing={setSelectedListing}
            onToggleFavorite={toggleFavorite}
            onRetry={reload}
            accessToken={session?.access_token}
            searchActionsTarget={searchActionsTarget}
            onOpenSeller={setSelectedSellerId}
          />
        )}
      </main>

      {session && (
        <Messages
          key={session.user.id}
          isOpen={showMessages}
          userId={session.user.id}
          initialMemberId={messageRecipientId}
          onClose={() => {
            setShowMessages(false)
            setMessageRecipientId(null)
          }}
        />
      )}

      {selectedListing && !purchaseListing && (
        <ListingDetails
          listing={selectedListing}
          key={selectedListing.id}
          listings={listings}
          onOpenListing={setSelectedListing}
          saved={favorites.includes(selectedListing.id)}
          onBuy={setPurchaseListing}
          canMessage={!!session}
          currentUserId={session?.user.id ?? null}
          onDeleted={handleListingDeleted}
          onEdited={handleListingEdited}
          onClose={closeListingDetails}
          onToggleFavorite={toggleFavorite}
          onMessage={messageSeller}
        />
      )}

      {session && purchaseListing && (
        <PurchaseDialog
          listing={purchaseListing}
          balance={account.walletBalance}
          fakeMoneyEnabled={account.fakeMoneyEnabled}
          busy={account.busy}
          error={account.error}
          onClose={() => setPurchaseListing(null)}
          onConfirm={confirmPurchase}
        />
      )}
      {session && account.ratingTransaction && (
        <RatingDialog
          transaction={account.ratingTransaction}
          busy={account.busy}
          onClose={account.dismissRating}
          onRate={rateSeller}
        />
      )}
      {session && (
        <SellListingForm
          key={`sell:${session.user.id}`}
          accessToken={session.access_token}
          listings={listings}
          isOpen={showSellForm}
          onClose={() => setShowSellForm(false)}
          onCreated={() =>
            setListingNotice(
              'Your listing was submitted for review. Clear listings are approved automatically; uncertain listings go to an admin.',
            )
          }
        />
      )}
    </div>
  )
}

export default App
