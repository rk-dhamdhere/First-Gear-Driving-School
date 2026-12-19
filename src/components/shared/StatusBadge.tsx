import type { ReactNode } from 'react'

export type StatusVariant =
  | 'enquiry'
  | 'trial'
  | 'enrolled'
  | 'cold'
  | 'waiting'
  | 'eligible'
  | 'expiring'
  | 'expired'
  | 'paid'
  | 'pending'
  | 'overdue'

interface StatusBadgeProps {
  variant: StatusVariant
  children?: ReactNode
}

const statusStyles: Record<StatusVariant, string> = {
  enquiry: 'bg-amber-100 text-amber-800 ring-amber-200 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/25',
  trial: 'bg-blue-100 text-blue-800 ring-blue-200 dark:bg-blue-400/15 dark:text-blue-300 dark:ring-blue-400/25',
  enrolled: 'bg-green-100 text-green-800 ring-green-200 dark:bg-green-400/15 dark:text-green-300 dark:ring-green-400/25',
  cold: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-400/15 dark:text-slate-300 dark:ring-slate-400/25',
  waiting: 'bg-orange-100 text-orange-800 ring-orange-200 dark:bg-orange-400/15 dark:text-orange-300 dark:ring-orange-400/25',
  eligible: 'bg-green-100 text-green-800 ring-green-200 dark:bg-green-400/15 dark:text-green-300 dark:ring-green-400/25',
  expiring: 'bg-amber-100 text-amber-800 ring-amber-200 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/25',
  expired: 'bg-red-100 text-red-800 ring-red-200 dark:bg-red-400/15 dark:text-red-300 dark:ring-red-400/25',
  paid: 'bg-green-100 text-green-800 ring-green-200 dark:bg-green-400/15 dark:text-green-300 dark:ring-green-400/25',
  pending: 'bg-amber-100 text-amber-800 ring-amber-200 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/25',
  overdue: 'bg-red-100 text-red-800 ring-red-200 dark:bg-red-400/15 dark:text-red-300 dark:ring-red-400/25',
}

export function StatusBadge({ variant, children }: StatusBadgeProps) {
  const label = children ?? variant.charAt(0).toUpperCase() + variant.slice(1)

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusStyles[variant]}`}
    >
      {label}
    </span>
  )
}
