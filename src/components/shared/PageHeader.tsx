import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  description?: string
  actions?: ReactNode
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="w1-page-header">
      <div className="w1-page-header__copy">
        <h1>{title}</h1>
        {description && <p className="w1-page-header__description">{description}</p>}
      </div>
      {actions && <div className="w1-page-header__actions">{actions}</div>}
    </header>
  )
}
