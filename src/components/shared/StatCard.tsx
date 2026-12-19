import type { ReactNode } from 'react'

interface StatCardProps {
  label: string
  value: ReactNode
  detail?: string
  icon?: ReactNode
  trend?: {
    value: string
    positive?: boolean
  }
}

export function StatCard({ label, value, detail, icon, trend }: StatCardProps) {
  return (
    <article className="rounded-lg border border-border bg-card p-5 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="text-3xl font-semibold tracking-tight text-card-foreground">{value}</p>
        </div>
        {icon && (
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
            {icon}
          </span>
        )}
      </div>
      {(detail || trend) && (
        <div className="mt-4 flex items-center gap-2 text-xs">
          {trend && (
            <span className={trend.positive ? 'font-semibold text-success' : 'font-semibold text-danger'}>
              {trend.value}
            </span>
          )}
          {detail && <span className="text-muted-foreground">{detail}</span>}
        </div>
      )}
    </article>
  )
}
