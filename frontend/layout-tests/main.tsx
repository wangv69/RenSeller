import { createRoot } from 'react-dom/client'
import Users from '../src/Users'
import Profile from '../src/Profile'
import App from '../src/App'
import ReportReview from '../src/features/reports/ReportReview'
import Moderation from '../src/Moderation'
import PurchaseDialog from '../src/features/listings/PurchaseDialog'
import RatingDialog from '../src/features/listings/RatingDialog'
import ListingDetails from '../src/features/listings/ListingDetails'
import '../src/index.css'
import '../src/App.css'

const query = new URLSearchParams(window.location.search)
const transaction = {
  id: 'demo-transaction',
  listingId: 1,
  title: 'Demo calculus book',
  seller: 'Demo Seller',
  sellerId: 'demo-seller',
  amount: '$12',
}
const listing = {
  id: 1,
  title: 'Demo calculus book',
  price: '$12',
  category: ['Textbooks'],
  condition: 'Good condition',
  seller: 'Demo Seller',
  sellerId: 'demo-seller',
  image: '',
  moderationStatus: 'approved' as const,
}
createRoot(document.getElementById('root')!).render(
  query.get('view') === 'app' ? (
    <App />
  ) : (
    <div className="app-shell">
      <main>
        {query.get('view') === 'users' ? (
          <Users userId="smoke-student" />
        ) : query.get('view') === 'reports' ? (
          <ReportReview userId="smoke-student" />
        ) : query.get('view') === 'moderation' ? (
          <Moderation onModerated={() => {}} />
        ) : query.get('view') === 'purchase' ? (
          <PurchaseDialog
            fakeMoneyEnabled
            listing={listing}
            balance={500}
            busy={false}
            error="Synthetic purchase failure. Please try again."
            onClose={() => {}}
            onConfirm={() => {}}
          />
        ) : query.get('view') === 'rating' ? (
          <RatingDialog
            transaction={transaction}
            busy={false}
            onRate={() => {}}
            onClose={() => {}}
          />
        ) : query.get('view') === 'owned-details' ? (
          <ListingDetails
            listing={{ ...listing, sellerId: 'smoke-student' }}
            saved={false}
            canMessage
            currentUserId="smoke-student"
            onDeleted={() => {}}
            onClose={() => {}}
            onToggleFavorite={() => {}}
            onMessage={() => {}}
          />
        ) : (
          <Profile
            userId="smoke-student"
            savedListings={[]}
            onToggleSaved={() => {}}
            onBack={() => {}}
            walletBalance={500}
            pendingTransactions={query.get('history') === 'populated' ? [transaction] : []}
            postedListings={query.get('history') === 'populated' ? [listing] : []}
          />
        )}
      </main>
    </div>
  ),
)
