import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  description?: string
  eyebrow?: string
  actions?: ReactNode
}

export function PageHeader({ title, description, eyebrow, actions }: PageHeaderProps) {
  return (
    <header className="w1-page-header">
      <div className="w1-page-header__copy">
        {eyebrow && (
          <p className="w1-eyebrow">{eyebrow}</p>
        )}
        <h1>{title}</h1>
        {description && <p className="w1-page-header__description">{description}</p>}
      </div>
      {actions && <div className="w1-page-header__actions">{actions}</div>}
    </header>
  )
}
