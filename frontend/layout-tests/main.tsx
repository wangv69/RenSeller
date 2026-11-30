import { createRoot } from 'react-dom/client'
import Users from '../src/Users'
import Profile from '../src/Profile'
import App from '../src/App'
import ReportReview from '../src/features/reports/ReportReview'
import '../src/index.css'
import '../src/App.css'

const query = new URLSearchParams(window.location.search)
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
        ) : (
          <Profile
            userId="smoke-student"
            savedListings={[]}
            onToggleSaved={() => {}}
            onBack={() => {}}
            walletBalance={500}
          />
        )}
      </main>
    </div>
  ),
)
