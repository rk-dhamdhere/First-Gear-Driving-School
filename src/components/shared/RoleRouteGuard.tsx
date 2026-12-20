import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { canAccessRoute, getAccessRole } from '@/lib/permissions'
import type { DemoRole } from '@/lib/roles'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'

interface RoleRouteGuardProps {
  role: DemoRole
  children: ReactNode
}

export function RoleRouteGuard({ role, children }: RoleRouteGuardProps) {
  const activeRole = useRoleStore((state) => state.activeRole)
  const accountType = useLearnerPortalStore((state) => state.account?.type)
  const { pathname } = useLocation()
  if (!activeRole) return <Navigate replace to="/login" />
  const accessRole = getAccessRole(activeRole, accountType)

  if (activeRole !== role || !canAccessRoute(accessRole, pathname)) {
    return (
      <main className="role-route-denied">
        <PermissionDenied
          description={`This URL is not available to the ${accessRole} role. Sign in with another account or contact the owner if you need access.`}
          title="Permission denied"
        />
      </main>
    )
  }

  return children
}
