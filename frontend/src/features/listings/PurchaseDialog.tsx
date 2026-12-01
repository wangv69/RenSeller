import type { Listing } from './listing'
import FeedbackNotice from '../../components/FeedbackNotice'

export default function PurchaseDialog({
  listing,
  balance,
  fakeMoneyEnabled,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  listing: Listing
  balance: number | null
  fakeMoneyEnabled: boolean | null | undefined
  busy: boolean
  error: string | null
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="transaction-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-title"
      >
        {fakeMoneyEnabled === true && <p className="eyebrow">FAKE MONEY TRANSACTION</p>}
        <h2 id="purchase-title">Confirm purchase</h2>
        <p>{listing.title}</p>
        <div className="transaction-summary">
          <span>
            Price <strong>{listing.price}</strong>
          </span>
          {fakeMoneyEnabled === true && balance !== null && (
            <>
              <span>
                Current balance <strong>${balance.toFixed(2)}</strong>
              </span>
              <span>
                Balance after purchase{' '}
                <strong>${Math.max(0, balance - Number(listing.price.slice(1))).toFixed(2)}</strong>
              </span>
            </>
          )}
        </div>
        {fakeMoneyEnabled === false && (
          <p>Arrange pickup in Messages and pay in person. Confirm receipt after pickup.</p>
        )}
        {fakeMoneyEnabled === null && <p>Checkout is unavailable. Reload the page to try again.</p>}
        {fakeMoneyEnabled === undefined && <p role="status">Loading payment settings…</p>}
        {error && <FeedbackNotice kind="error">{error}</FeedbackNotice>}
        <div className="modal-actions">
          <button className="cancel-button" type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className="sell-button"
            type="button"
            disabled={busy || typeof fakeMoneyEnabled !== 'boolean'}
            onClick={onConfirm}
          >
            {busy ? 'Purchasing…' : 'Confirm purchase'}
          </button>
        </div>
      </div>
    </div>
  )
}
