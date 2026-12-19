import type { ReactNode } from 'react'
import type { PermissionAction } from '@/lib/permissions'
import { canAccessAction, getAccessRole } from '@/lib/permissions'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'

interface CanProps {
  action: PermissionAction
  children: ReactNode
  fallback?: ReactNode
}

export function Can({ action, children, fallback = null }: CanProps) {
  const activeRole = useRoleStore((state) => state.activeRole)
  const accountType = useLearnerPortalStore((state) => state.account?.type)
  const accessRole = getAccessRole(activeRole, accountType)

  return canAccessAction(accessRole, action) ? children : fallback
}
