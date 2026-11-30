import type { Listing } from './listing'
import FeedbackNotice from '../../components/FeedbackNotice'

export default function PurchaseDialog({
  listing,
  balance,
  busy,
  error,
  onConfirm,
  onClose,
  fakeMoneyEnabled,
  paymentNotice,
  onRetryMode,
}: {
  listing: Listing
  balance: number
  busy: boolean
  error: string | null
  onConfirm: () => void
  onClose: () => void
  fakeMoneyEnabled: boolean | null | undefined
  paymentNotice?: string
  onRetryMode?: () => void
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="transaction-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-title"
      >
        <p className="eyebrow">
          {fakeMoneyEnabled === false
            ? 'PAY AT PICKUP'
            : fakeMoneyEnabled === true
              ? 'DEMO MONEY TRANSACTION'
              : 'CHECKOUT'}
        </p>
        <h2 id="purchase-title">Confirm purchase</h2>
        <p>{listing.title}</p>
        <div className="transaction-summary">
          <span>
            Price <strong>{listing.price}</strong>
          </span>
          {fakeMoneyEnabled === true && (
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
          <p>
            Arrange pickup with the seller in Messages and pay in person. Confirm receipt after you
            get the item.
          </p>
        )}
        {fakeMoneyEnabled === undefined && (
          <FeedbackNotice kind="info">Loading checkout settings...</FeedbackNotice>
        )}
        {fakeMoneyEnabled === null && (
          <FeedbackNotice
            kind="error"
            action={
              onRetryMode ? { label: 'Retry checkout settings', onClick: onRetryMode } : undefined
            }
          >
            {error ?? 'Checkout settings are unavailable. Please retry.'}
          </FeedbackNotice>
        )}
        {paymentNotice && <FeedbackNotice kind="info">{paymentNotice}</FeedbackNotice>}
        {error && fakeMoneyEnabled !== null && error !== paymentNotice && (
          <FeedbackNotice kind="error">{error}</FeedbackNotice>
        )}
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
