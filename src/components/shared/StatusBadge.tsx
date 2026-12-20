import type { ReactNode } from 'react'
import { Badge, type BadgeTone } from '@/components/shared/DesignPrimitives'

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

const statusTones: Record<StatusVariant, BadgeTone> = {
  enquiry: 'warning',
  trial: 'info',
  enrolled: 'success',
  cold: 'neutral',
  waiting: 'warning',
  eligible: 'success',
  expiring: 'warning',
  expired: 'danger',
  paid: 'success',
  pending: 'warning',
  overdue: 'danger',
}

export function StatusBadge({ variant, children }: StatusBadgeProps) {
  const label = children ?? variant.charAt(0).toUpperCase() + variant.slice(1)

  return (
    <Badge tone={statusTones[variant]}>
      {label}
    </Badge>
  )
}
