import type { ReactNode } from 'react'
import './FeedbackNotice.css'

type Props = {
  kind: 'error' | 'success' | 'info'
  title?: string
  children: ReactNode
  compact?: boolean
  role?: 'alert' | 'status'
  action?: { label: string; onClick: () => void; disabled?: boolean }
}

export default function FeedbackNotice({
  kind,
  title,
  children,
  compact = false,
  role,
  action,
}: Props) {
  return (
    <div
      className={`feedback-notice feedback-notice--${kind}${compact ? ' feedback-notice--compact' : ''}`}
    >
      <svg className="feedback-notice-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8" />
        <path
          d={
            kind === 'success'
              ? 'm6 10 3 3 5-6'
              : kind === 'info'
                ? 'M10 9v5m0-8h.01'
                : 'M10 6v5m0 3h.01'
          }
        />
      </svg>
      <div className="feedback-notice-copy" role={role ?? (kind === 'error' ? 'alert' : 'status')}>
        {title && <strong className="feedback-notice-title">{title}</strong>}
        <div className="feedback-notice-message">{children}</div>
      </div>
      {action && (
        <button
          className="feedback-notice-action"
          type="button"
          disabled={action.disabled}
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
