import {
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  CarFront,
  ChartNoAxesCombined,
  ClipboardCheck,
  CreditCard,
  Gauge,
  History,
  LayoutDashboard,
  Map,
  Route,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { DemoRole } from '@/lib/roles'

export interface RoleNavigationItem {
  label: string
  segment: string
  icon: LucideIcon
}

export const roleNavigation: Record<DemoRole, RoleNavigationItem[]> = {
  officer: [
    { label: 'Enquiries', segment: 'enquiries', icon: UserRound },
    { label: 'Learners', segment: 'learners', icon: Users },
    { label: 'Calendar', segment: 'calendar', icon: CalendarDays },
    { label: 'RTO Pipeline', segment: 'rto', icon: Route },
    { label: 'Payments', segment: 'payments', icon: CreditCard },
    { label: 'Fleet', segment: 'fleet', icon: CarFront },
  ],
  owner: [
    { label: 'Overview', segment: 'overview', icon: LayoutDashboard },
    { label: 'Live Map', segment: 'live-map', icon: Map },
    { label: 'Vehicles', segment: 'vehicles', icon: CarFront },
    { label: 'Payroll & Staff', segment: 'payroll', icon: Users },
    { label: 'Audit Trail', segment: 'audit', icon: History },
  ],
  instructor: [
    { label: 'Today', segment: 'today', icon: CalendarCheck2 },
    { label: 'Pre-Trip', segment: 'pre-trip', icon: ClipboardCheck },
    { label: 'Scorecard', segment: 'scorecard', icon: Gauge },
  ],
  learner: [
    { label: 'Book', segment: 'book', icon: CalendarPlus },
    { label: 'Onboarding', segment: 'onboarding', icon: ClipboardCheck },
    { label: 'Progress', segment: 'progress', icon: ChartNoAxesCombined },
    { label: 'Practice', segment: 'practice', icon: BookOpen },
    { label: 'Payments', segment: 'payments', icon: CreditCard },
  ],
}

export const roleUnreadCounts: Record<DemoRole, number> = {
  officer: 5,
  owner: 3,
  instructor: 2,
  learner: 1,
}

export const roleLabels: Record<DemoRole, string> = {
  officer: 'Officer',
  owner: 'Owner',
  instructor: 'Instructor',
  learner: 'Learner',
}
