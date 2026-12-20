import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { roleLabels } from '@/config/roleNavigation'
import { useRoleStore } from '@/stores/roleStore'

export interface AuditDraft {
  actor?: string
  action: string
  entityType: string
  entityId: string
  entityLabel: string
  relatedEntityIds?: string[]
  before?: unknown
  after?: unknown
  reason?: string
}

export interface AuditRecord extends Omit<AuditDraft, 'actor'> {
  id: string
  actor: string
  timestamp: string
  before: unknown
  after: unknown
}

interface AuditStore {
  entries: AuditRecord[]
  append: (draft: AuditDraft) => void
}

const sensitiveField = /otp|one.?time|password|secret|token|signature|base64|data.?url|document|file|upload|image|content|binary/i

function sanitize(value: unknown, fieldName = ''): unknown {
  if (sensitiveField.test(fieldName)) return '[REDACTED]'
  if (typeof value === 'string') {
    return value
      .replace(/data:[^,\s]*;base64,[A-Za-z0-9+/=]+/gi, '[REDACTED]')
      .replace(/\b(?:otp|one[- ]time(?:\s+(?:password|code))?)\s*[:#-]?\s*\d{4,8}\b/gi, '[REDACTED]')
      .replace(/\b\d{6}\b/g, '[REDACTED]')
  }
  if (Array.isArray(value)) return value.map((item) => sanitize(item))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, sanitize(item, key)]),
    )
  }
  return value
}

function makeRecord(draft: AuditDraft): AuditRecord {
  const activeRole = useRoleStore.getState().activeRole
  return {
    ...draft,
    actor: String(sanitize(draft.actor ?? roleLabels[activeRole], 'actor')),
    action: String(sanitize(draft.action, 'action')),
    entityType: String(sanitize(draft.entityType, 'entityType')),
    entityId: String(sanitize(draft.entityId, 'entityId')),
    entityLabel: String(sanitize(draft.entityLabel, 'entityLabel')),
    id: `audit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    before: sanitize(draft.before),
    after: sanitize(draft.after),
    reason: draft.reason ? String(sanitize(draft.reason)) : undefined,
    relatedEntityIds: draft.relatedEntityIds
      ? draft.relatedEntityIds.map((id) => String(sanitize(id, 'relatedEntityId')))
      : undefined,
  }
}

export const useAuditStore = create<AuditStore>()(persist(
  (set) => ({
    entries: [],
    append: (draft) => set((state) => ({ entries: [...state.entries, makeRecord(draft)] })),
  }),
  {
    name: 'firstgear-audit-trail-v1',
    storage: createJSONStorage(() => localStorage),
  },
))

export function recordAudit(draft: AuditDraft) {
  useAuditStore.getState().append(draft)
}
