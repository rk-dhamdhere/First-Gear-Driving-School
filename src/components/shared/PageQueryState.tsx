import type { ReactNode } from 'react'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'

interface PageQueryStateProps {
  className: string
  loadingLabel: string
  errorTitle: string
  error?: unknown
  isPending: boolean
  onRetry: () => void
}

export function PageQueryState({
  className,
  loadingLabel,
  errorTitle,
  error,
  isPending,
  onRetry,
}: PageQueryStateProps): ReactNode {
  if (isPending) {
    return (
      <main className={className}>
        <div aria-label={loadingLabel} className="page-query-loading" role="status">
          <span className="sr-only">{loadingLabel}</span>
          <LoadingSkeleton lines={5} />
        </div>
      </main>
    )
  }

  if (error) {
    return (
      <main className={className}>
        <ErrorState
          description={error instanceof Error ? error.message : 'The requested data could not be loaded.'}
          onRetry={onRetry}
          title={errorTitle}
        />
      </main>
    )
  }

  return null
}
