import type { ReactNode } from 'react'

interface EmptyStateProps {
  title: string
  description?: string
  icon?: ReactNode
  action?: ReactNode
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className={`w1-empty-state ${icon ? 'w1-empty-state--with-icon' : ''}`}>
      {icon && (
        <span className="w1-empty-state__icon">
          {icon}
        </span>
      )}
      <div className="w1-empty-state__copy">
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="w1-empty-state__action">{action}</div>}
    </div>
  )
}
