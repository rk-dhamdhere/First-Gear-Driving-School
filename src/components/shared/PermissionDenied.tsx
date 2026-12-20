import { ShieldX } from 'lucide-react'
import type { ReactNode } from 'react'

interface PermissionDeniedProps {
  title?: string
  description?: string
  action?: ReactNode
}

export function PermissionDenied({
  title = 'Access restricted',
  description = "You don't have permission to view this section. Contact your administrator if you think you should have access.",
  action,
}: PermissionDeniedProps) {
  return (
    <div role="status" className="w1-empty-state w1-empty-state--with-icon">
      <ShieldX aria-hidden="true" className="w1-state-icon" />
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
        {action && <div className="w1-empty-state__action">{action}</div>}
      </div>
    </div>
  )
}
