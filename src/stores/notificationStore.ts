import { create } from 'zustand'
import type { DemoRole } from '@/lib/roles'

export type NotificationKind =
  | 'll-expiring'
  | 'unpaid-balance'
  | 'pending-verification'
  | 'breakdown'
  | 'upcoming-test'
  | 'automation-failed'

export interface AppNotification {
  id: string
  kind: NotificationKind
  title: string
  description: string
  time: string
  roles: DemoRole[]
  destinations: Partial<Record<DemoRole, string>>
  unread: boolean
  needsAction: boolean
  acknowledged: boolean
  retryQueued: boolean
}

interface NotificationStore {
  notifications: AppNotification[]
  markAsRead: (id: string) => void
  markAllAsRead: (role: DemoRole) => void
  acknowledge: (id: string) => void
  retryAutomation: (id: string) => void
}

const initialNotifications: AppNotification[] = [
  {
    id: 'll-expiring-sara',
    kind: 'll-expiring',
    title: 'Learner licence expiring soon',
    description: 'Sara Nair’s LL expires in 14 days. Confirm the test plan.',
    time: '12 min ago',
    roles: ['officer', 'owner'],
    destinations: { officer: '/officer/rto', owner: '/owner/overview' },
    unread: true,
    needsAction: true,
    acknowledged: false,
    retryQueued: false,
  },
  {
    id: 'unpaid-balance-anvi',
    kind: 'unpaid-balance',
    title: 'Course balance is overdue',
    description: 'Anvi Gaikwad has ₹700 pending for the Refresher course.',
    time: '38 min ago',
    roles: ['officer', 'owner'],
    destinations: { officer: '/officer/payments', owner: '/owner/overview' },
    unread: true,
    needsAction: true,
    acknowledged: false,
    retryQueued: false,
  },
  {
    id: 'verification-mira',
    kind: 'pending-verification',
    title: 'Documents pending verification',
    description: 'Mira Apte’s ID proof and address proof are awaiting review.',
    time: '1 hr ago',
    roles: ['officer'],
    destinations: { officer: '/officer/learners?learner=learner-016' },
    unread: true,
    needsAction: true,
    acknowledged: false,
    retryQueued: false,
  },
  {
    id: 'breakdown-car-08',
    kind: 'breakdown',
    title: 'Breakdown SOS · MH12 FG 2108',
    description: 'Replacement vehicle requested near Baner. Instructor confirmation pending.',
    time: '4 min ago',
    roles: ['officer', 'owner'],
    destinations: { officer: '/officer/fleet', owner: '/owner/live-map' },
    unread: true,
    needsAction: true,
    acknowledged: false,
    retryQueued: false,
  },
  {
    id: 'upcoming-test-isha',
    kind: 'upcoming-test',
    title: 'RTO test coming up',
    description: 'Ishaan Phadke’s test is scheduled for tomorrow at 9:30 AM.',
    time: '2 hr ago',
    roles: ['officer', 'owner'],
    destinations: { officer: '/officer/rto', owner: '/owner/overview' },
    unread: false,
    needsAction: false,
    acknowledged: false,
    retryQueued: false,
  },
  {
    id: 'automation-enrolment',
    kind: 'automation-failed',
    title: 'Enrolment message failed',
    description: 'WhatsApp welcome message for Kunal Kadam was not delivered.',
    time: 'Yesterday',
    roles: ['officer', 'owner'],
    destinations: { officer: '/officer/enquiries', owner: '/owner/overview' },
    unread: true,
    needsAction: true,
    acknowledged: false,
    retryQueued: false,
  },
]

export const useNotificationStore = create<NotificationStore>((set) => ({
  notifications: initialNotifications,
  markAsRead: (id) => set((state) => ({
    notifications: state.notifications.map((notification) =>
      notification.id === id ? { ...notification, unread: false } : notification,
    ),
  })),
  markAllAsRead: (role) => set((state) => ({
    notifications: state.notifications.map((notification) =>
      notification.roles.includes(role) ? { ...notification, unread: false } : notification,
    ),
  })),
  acknowledge: (id) => set((state) => ({
    notifications: state.notifications.map((notification) =>
      notification.id === id
        ? { ...notification, unread: false, needsAction: false, acknowledged: true }
        : notification,
    ),
  })),
  retryAutomation: (id) => set((state) => ({
    notifications: state.notifications.map((notification) =>
      notification.id === id && notification.kind === 'automation-failed'
        ? { ...notification, unread: false, needsAction: false, retryQueued: true }
        : notification,
    ),
  })),
}))
