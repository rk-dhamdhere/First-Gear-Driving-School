import type { ReactNode } from 'react'

import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'

export function LearnerAccountGuard({ children }: { children: ReactNode }) {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const profileAction = account?.type === 'parent' ? 'learner.authorizedProfile.view' : 'learner.ownProfile.view'

  if (!account || !activeRole || !canAccessAction(getAccessRole(activeRole, account.type), profileAction) || !isLearnerAuthorized(account, account.learnerId)) {
    return (
      <main className="role-route-denied">
        <PermissionDenied
          description="No learner record is linked to this login yet. A parent sees it after the learner has agreed."
          title="No learner linked"
        />
      </main>
    )
  }

  return children
}
