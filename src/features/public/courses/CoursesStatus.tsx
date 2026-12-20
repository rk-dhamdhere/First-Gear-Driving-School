import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'

/** Shown in place of the courses until they have loaded. */
export function CoursesStatus({ error, onRetry }: { error: Error | null; onRetry: () => unknown }) {
  return error
    ? <ErrorState description={error.message} onRetry={() => { onRetry() }} title="Could not load the courses" />
    : <div role="status"><span className="sr-only">Loading courses</span><LoadingSkeleton lines={5} /></div>
}
