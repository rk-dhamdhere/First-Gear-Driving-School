import type { LessonStatus, MockLesson } from '@/mocks/types'

export type LessonQuotaImpact = 'CONSUMED' | 'NOT_CONSUMED' | 'NOT_APPLICABLE'

export interface LessonStatusEvent {
  id: string
  lessonId: string
  fromStatus: LessonStatus
  toStatus: LessonStatus
  at: string
  actor: string
  reason: string
  approvalReason?: string
  quotaImpact: LessonQuotaImpact
}

export interface LessonQuotaUsage {
  completedLessons: number
  policyDeductions: number
  used: number
}

const transitions: Record<LessonStatus, readonly LessonStatus[]> = {
  BOOKED: ['IN_PROGRESS', 'CANCELLED', 'NO_SHOW'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: ['BOOKED', 'CANCELLED', 'NO_SHOW'],
  CANCELLED: [],
  NO_SHOW: [],
}

export function getValidLessonTransitions(status: LessonStatus): readonly LessonStatus[] {
  return transitions[status]
}

export function getLessonTransitionError(
  fromStatus: LessonStatus,
  toStatus: LessonStatus,
  reason = '',
  approvalReason = '',
): string | null {
  if (!transitions[fromStatus].includes(toStatus)) {
    return `Cannot change a lesson from ${fromStatus.replace('_', ' ')} to ${toStatus.replace('_', ' ')}.`
  }
  if ((toStatus === 'CANCELLED' || toStatus === 'NO_SHOW') && !reason.trim()) {
    return 'A reason is required to cancel a lesson or mark it no-show.'
  }
  if (fromStatus === 'COMPLETED' && !approvalReason.trim()) {
    return 'An approval reason is required to correct a completed lesson.'
  }
  return null
}

export function applyLessonStatusOverrides<T extends { id: string; status: LessonStatus }>(
  lessons: T[],
  overrides: Partial<Record<string, LessonStatus>>,
): T[] {
  return lessons.map((lesson) => {
    const status = overrides[lesson.id]
    return status && status !== lesson.status ? { ...lesson, status } : lesson
  })
}

export function calculateLessonQuotaUsage(
  learnerId: string,
  lessons: MockLesson[],
  events: LessonStatusEvent[],
): LessonQuotaUsage {
  let completedLessons = 0
  let policyDeductions = 0

  for (const lesson of lessons) {
    if (lesson.learnerId !== learnerId) continue
    if (lesson.status === 'COMPLETED') {
      completedLessons += 1
      continue
    }
    if (lesson.status !== 'CANCELLED' && lesson.status !== 'NO_SHOW') continue
    const lessonEvents = events.filter((event) => event.lessonId === lesson.id)
    if (lessonEvents.at(-1)?.quotaImpact === 'CONSUMED') policyDeductions += 1
  }

  return {
    completedLessons,
    policyDeductions,
    used: completedLessons + policyDeductions,
  }
}
