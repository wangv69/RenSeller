import './Pagination.css'

type Props = {
  label: string
  page: number
  hasNext: boolean
  disabled?: boolean
  onPrevious: () => void
  onNext: () => void
}

export default function Pagination({
  label,
  page,
  hasNext,
  disabled = false,
  onPrevious,
  onNext,
}: Props) {
  return (
    <nav className="pagination" aria-label={`${label} pagination`}>
      <button
        className="filter-button"
        type="button"
        disabled={disabled || page <= 1}
        onClick={onPrevious}
      >
        Previous {label.toLowerCase()}
      </button>
      <span className="pagination-page">Page {page}</span>
      <button
        className="filter-button"
        type="button"
        disabled={disabled || !hasNext}
        onClick={onNext}
      >
        Next {label.toLowerCase()}
      </button>
    </nav>
  )
}
