import { AlertTriangle, ArrowRight } from 'lucide-react'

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
    <div role="alert" className="flex flex-col gap-4 rounded-lg border border-orange-200 bg-orange-50 p-4 sm:flex-row sm:items-center dark:border-orange-900 dark:bg-orange-950/30">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-orange-100 text-warning dark:bg-orange-400/15">
        <AlertTriangle aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-orange-800 hover:text-orange-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:text-orange-300"
        >
          {actionLabel}
          <ArrowRight aria-hidden="true" className="size-4" />
        </button>
      )}
    </div>
  )
}
