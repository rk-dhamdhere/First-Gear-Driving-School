import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'

export function LearnerAccountGuard({ children }: { children: ReactNode }) {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const accessRole = getAccessRole(activeRole, account?.type)
  const profileAction = account?.type === 'parent' ? 'learner.authorizedProfile.view' : 'learner.ownProfile.view'

  if (!account || !canAccessAction(accessRole, profileAction) || !isLearnerAuthorized(account, account.learnerId)) {
    return (
      <main className="role-route-denied">
        <PermissionDenied
          action={!account ? <Link to="/login">Sign in to your learner account</Link> : undefined}
          description={!account
            ? 'Sign in with your phone and OTP before opening learner records.'
            : 'No learner profile is explicitly authorized for this account.'}
          title={!account ? 'Sign in required' : 'Permission denied'}
        />
      </main>
    )
  }

  return children
}
