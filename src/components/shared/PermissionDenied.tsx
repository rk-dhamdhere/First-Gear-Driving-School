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
    <div role="status" className="flex min-h-52 flex-col items-center justify-center rounded-lg border border-border bg-card px-6 py-10 text-center shadow-card">
      <span className="mb-4 grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
        <ShieldX aria-hidden="true" className="size-5" />
      </span>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
