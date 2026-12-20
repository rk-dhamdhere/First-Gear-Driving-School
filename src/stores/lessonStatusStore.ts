import { create } from 'zustand'
import {
  getLessonTransitionError,
  type LessonQuotaImpact,
  type LessonStatusEvent,
} from '@/lib/lessonStatus'
import type { LessonStatus } from '@/mocks/types'
import { recordAudit } from '@/stores/auditStore'

interface TransitionDetails {
  actor: string
  reason?: string
  approvalReason?: string
  quotaImpact?: LessonQuotaImpact
  entityLabel?: string
  relatedEntityIds?: string[]
}

type TransitionResult =
  | { ok: true; event: LessonStatusEvent }
  | { ok: false; error: string }

interface LessonStatusStore {
  statusOverrides: Partial<Record<string, LessonStatus>>
  events: LessonStatusEvent[]
  transitionLesson: (
    lessonId: string,
    currentStatus: LessonStatus,
    nextStatus: LessonStatus,
    details: TransitionDetails,
  ) => TransitionResult
}

export const useLessonStatusStore = create<LessonStatusStore>((set, get) => ({
  statusOverrides: {},
  events: [],
  transitionLesson: (lessonId, baseStatus, nextStatus, details) => {
    const currentStatus = get().statusOverrides[lessonId] ?? baseStatus
    const reason = details.reason?.trim() ?? ''
    const approvalReason = details.approvalReason?.trim() ?? ''
    const error = getLessonTransitionError(currentStatus, nextStatus, reason, approvalReason)
    if (error) return { ok: false, error }

    const event: LessonStatusEvent = {
      id: `${lessonId}-${Date.now()}-${get().events.length}`,
      lessonId,
      fromStatus: currentStatus,
      toStatus: nextStatus,
      at: new Date().toISOString(),
      actor: details.actor,
      reason: reason || (nextStatus === 'IN_PROGRESS' ? 'Lesson started' : nextStatus === 'COMPLETED' ? 'Lesson completed' : ''),
      approvalReason: approvalReason || undefined,
      quotaImpact: details.quotaImpact ?? 'NOT_APPLICABLE',
    }
    set((state) => ({
      statusOverrides: { ...state.statusOverrides, [lessonId]: nextStatus },
      events: [...state.events, event],
    }))
    recordAudit({
      actor: details.actor,
      action: 'Lesson status changed',
      entityType: 'lesson',
      entityId: lessonId,
      entityLabel: details.entityLabel ?? `Lesson ${lessonId}`,
      relatedEntityIds: details.relatedEntityIds,
      before: { status: currentStatus },
      after: { status: nextStatus, quotaImpact: event.quotaImpact },
      reason: reason || approvalReason || event.reason,
    })
    return { ok: true, event }
  },
}))
