import { AlertCircle } from 'lucide-react'

interface ErrorStateProps {
  title?: string
  description: string
  onRetry?: () => void
  retryLabel?: string
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  onRetry,
  retryLabel = 'Try again',
}: ErrorStateProps) {
  return (
    <div role="alert" className="w1-error-state">
      <AlertCircle aria-hidden="true" className="w1-state-icon" />
      <div className="w1-error-state__copy">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="w1-button w1-button--secondary"
        >
          {retryLabel}
        </button>
      )}
    </div>
  )
}
