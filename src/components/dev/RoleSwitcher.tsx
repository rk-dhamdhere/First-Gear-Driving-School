import { useLocation, useNavigate } from 'react-router-dom'
import { roleLabels } from '@/config/roleNavigation'
import { isConflictRoute } from '@/lib/devPageStates'
import { demoRoles, roleBasePaths } from '@/lib/roles'
import { PermissionsPanel } from '@/components/dev/PermissionsPanel'
import { useDevPageStateStore, type DevPageState } from '@/stores/devPageStateStore'
import { useRoleStore } from '@/stores/roleStore'

function RoleSwitcher() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const activeRole = useRoleStore((state) => state.activeRole)
  const setActiveRole = useRoleStore((state) => state.setActiveRole)
  const pageState = useDevPageStateStore((state) => state.state)
  const setPageState = useDevPageStateStore((state) => state.setState)
  const isRolePage = demoRoles.some((role) => pathname === roleBasePaths[role] || pathname.startsWith(`${roleBasePaths[role]}/`))
  const isLoginPage = pathname === '/login'

  function handleChange(value: string) {
    const nextRole = demoRoles.find((role) => role === value)
    if (!nextRole) return
    setActiveRole(nextRole)
    if (!isLoginPage) navigate(roleBasePaths[nextRole])
  }

  return (
    <div className={`dev-role-switcher${isLoginPage ? ' dev-role-switcher--login' : ''}`}>
      <label>
        <span>DEV ROLE</span>
        <select
          aria-label="Switch demo role"
          onChange={(event) => handleChange(event.target.value)}
          value={activeRole}
        >
          {demoRoles.map((role) => (
            <option key={role} value={role}>{roleLabels[role]}</option>
          ))}
        </select>
      </label>
      {import.meta.env.DEV && isRolePage && (
        <label>
          <span>PAGE STATE</span>
          <select
            aria-label="Force page state"
            onChange={(event) => setPageState(event.target.value as DevPageState)}
            value={pageState}
          >
            <option value="normal">Normal</option>
            <option value="loading">Loading</option>
            <option value="empty">Empty</option>
            <option value="error">Error</option>
            <option disabled={!isConflictRoute(pathname)} value="conflict">Conflict (409)</option>
            <option value="permission-denied">Denied</option>
          </select>
        </label>
      )}
      <PermissionsPanel />
    </div>
  )
}

export default RoleSwitcher
