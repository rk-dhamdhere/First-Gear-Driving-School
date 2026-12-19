import { useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { ConflictBanner } from '@/components/shared/ConflictBanner'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { isConflictRoute } from '@/lib/devPageStates'
import { useDevPageStateStore } from '@/stores/devPageStateStore'

export function ForcedPageState() {
  const queryClient = useQueryClient()
  const pathname = useLocation().pathname
  const state = useDevPageStateStore((store) => store.state)
  const setState = useDevPageStateStore((store) => store.setState)

  if (state === 'normal') return null
  if (state === 'loading') {
    return (
      <div aria-label="Loading page data" className="forced-page-state" role="status">
        <span className="sr-only">Loading page data</span>
        <LoadingSkeleton lines={6} />
      </div>
    )
  }
  if (state === 'empty') {
    return (
      <div className="forced-page-state">
        <EmptyState description="There is nothing to show for the current filters." title="No records found" />
      </div>
    )
  }
  if (state === 'error') {
    return (
      <div className="forced-page-state">
        <ErrorState
          description="The demo request failed. Retry to reload active page data."
          onRetry={() => {
            setState('normal')
            void queryClient.refetchQueries({ type: 'active' })
          }}
          title="Unable to load this page"
        />
      </div>
    )
  }
  if (state === 'permission-denied') {
    return (
      <div className="forced-page-state">
        <PermissionDenied title="Permission denied" />
      </div>
    )
  }
  if (state === 'conflict' && isConflictRoute(pathname)) {
    return (
      <div className="forced-page-state">
        <ConflictBanner
          description="The requested booking or payment was already changed. Refresh the latest data before retrying. (HTTP 409)"
          onAction={() => setState('normal')}
          title="409 · Conflict detected"
          actionLabel="Dismiss"
        />
      </div>
    )
  }
  if (state === 'conflict') {
    return (
      <div className="forced-page-state">
        <EmptyState
          description="The 409 conflict test is available on booking and payment pages."
          title="Conflict state is route-specific"
        />
      </div>
    )
  }

  return null
}
