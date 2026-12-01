import type { PendingTransaction } from '../../Profile'

export default function RatingDialog({
  transaction,
  busy,
  onRate,
  onClose,
}: {
  transaction: PendingTransaction
  busy: boolean
  onRate: (rating: number) => void
  onClose: () => void
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="transaction-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rating-title"
      >
        <p className="eyebrow">TRANSACTION COMPLETE</p>
        <h2 id="rating-title">Rate {transaction.seller}</h2>
        <p>You confirmed receipt of {transaction.title}. How was the seller?</p>
        <div className="rating-actions">
          {[1, 2, 3, 4, 5].map((rating) => (
            <button
              key={rating}
              type="button"
              disabled={busy}
              aria-label={`Rate seller ${rating} stars`}
              onClick={() => onRate(rating)}
            >
              ★
            </button>
          ))}
        </div>
        <button className="cancel-button" type="button" disabled={busy} onClick={onClose}>
          Maybe later
        </button>
      </div>
    </div>
  )
}
