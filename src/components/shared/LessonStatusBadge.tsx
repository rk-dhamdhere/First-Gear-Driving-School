import type { LessonStatus } from '@/types/domain'
import '@/styles/lesson-status.css'

const labels: Record<LessonStatus, string> = {
  BOOKED: 'Booked',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No show',
}

export function LessonStatusBadge({ status, compact = false }: { status: LessonStatus; compact?: boolean }) {
  return (
    <span className={`lesson-status-badge lesson-status-badge--${status.toLowerCase()}${compact ? ' lesson-status-badge--compact' : ''}`}>
      {labels[status]}
    </span>
  )
}
