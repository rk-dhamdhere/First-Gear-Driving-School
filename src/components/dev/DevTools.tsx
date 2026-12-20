import { useLocation } from 'react-router-dom'
import { isConflictRoute } from '@/lib/devPageStates'
import { demoRoles, roleBasePaths } from '@/lib/roles'
import { PermissionsPanel } from '@/components/dev/PermissionsPanel'
import { useDevPageStateStore, type DevPageState } from '@/stores/devPageStateStore'

function DevTools() {
  const { pathname } = useLocation()
  const pageState = useDevPageStateStore((state) => state.state)
  const setPageState = useDevPageStateStore((state) => state.setState)
  const isRolePage = demoRoles.some((role) => pathname === roleBasePaths[role] || pathname.startsWith(`${roleBasePaths[role]}/`))

  if (!import.meta.env.DEV || !isRolePage) return null

  return (
    <div className="dev-role-switcher">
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
      <PermissionsPanel />
    </div>
  )
}

export default DevTools
