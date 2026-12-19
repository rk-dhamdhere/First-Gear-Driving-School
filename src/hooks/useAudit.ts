import { useCallback } from 'react'
import type { AuditDraft } from '@/stores/auditStore'
import { recordAudit } from '@/stores/auditStore'

export function useAudit() {
  return useCallback((draft: AuditDraft) => recordAudit(draft), [])
}
