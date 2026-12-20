import { ArrowRight } from 'lucide-react'

interface ConflictBannerProps {
  title?: string
  description: string
  actionLabel?: string
  onAction?: () => void
}

export function ConflictBanner({
  title = 'Schedule conflict detected',
  description,
  actionLabel = 'Review schedule',
  onAction,
}: ConflictBannerProps) {
  return (
    <div role="alert" className="w1-conflict-banner">
      <span aria-hidden="true" className="w1-conflict-banner__dot" />
      <div className="w1-conflict-banner__copy">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="w1-conflict-banner__action"
        >
          {actionLabel}
          <ArrowRight aria-hidden="true" className="size-4" />
        </button>
      )}
    </div>
  )
}
