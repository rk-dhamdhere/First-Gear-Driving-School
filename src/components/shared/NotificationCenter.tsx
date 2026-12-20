import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Bell, Check, CheckCheck, ShieldAlert, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '@/lib/api'
import type { DemoRole } from '@/lib/roles'
import { prettyDateTime } from '@/lib/time'
import { useSocket } from '@/lib/useSocket'
import { useRoleStore } from '@/stores/roleStore'
import type { Notification } from '@/types/domain'
import '@/styles/notification-center.css'

type NotificationTab = 'all' | 'unread' | 'needs-action'

const tabs: { id: NotificationTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'needs-action', label: 'Needs action' },
]

const severityIcons = { INFO: Bell, WARNING: AlertTriangle, CRITICAL: ShieldAlert }
// Reuses the icon colours that the stylesheet already has.
const severityStyles = { INFO: 'upcoming-test', WARNING: 'unpaid-balance', CRITICAL: 'breakdown' }

const needsAction = (notification: Notification) => notification.severity !== 'INFO' && !notification.acknowledged_at

function destinationFor({ entity_type: type, entity_id: id }: Notification, role: DemoRole | null) {
  if (!type) return undefined
  const about = (...words: string[]) => words.some((word) => type.toLowerCase().includes(word))
  if (role === 'officer') {
    if (about('rto')) return '/officer/rto'
    if (about('payment', 'invoice')) return '/officer/payments'
    if (about('vehicle', 'breakdown', 'fine', 'impact')) return '/officer/fleet'
    if (about('learner')) return `/officer/learners?learner=${id}`
    if (about('reservation', 'lesson')) return '/officer/calendar'
  }
  if (role === 'owner' && about('vehicle', 'breakdown', 'impact')) return '/owner/live-map'
  return undefined
}

export default function NotificationCenter() {
  const activeRole = useRoleStore((state) => state.activeRole)
  const { data: notifications = [], error: loadError } = useQuery({
    queryKey: ['notifications'],
    queryFn: api.getNotifications,
    // Only a fallback for when the socket is down.
    refetchInterval: 60_000,
  })
  const queryClient = useQueryClient()
  useSocket('/ws/notifications', (data) => {
    if ((data as { type: string }).type === 'notifications') void queryClient.invalidateQueries({ queryKey: ['notifications'] })
  })
  const markAsRead = useMutation({ mutationFn: api.readNotification })
  const markAllAsRead = useMutation({ mutationFn: api.readAllNotifications })
  const acknowledge = useMutation({ mutationFn: api.acknowledgeNotification })
  const error = loadError ?? markAsRead.error ?? markAllAsRead.error ?? acknowledge.error
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<NotificationTab>('all')

  const unreadCount = notifications.filter((notification) => !notification.read_at).length
  const counts: Record<NotificationTab, number> = {
    all: notifications.length,
    unread: unreadCount,
    'needs-action': notifications.filter(needsAction).length,
  }
  const filteredNotifications = notifications.filter((notification) => {
    if (activeTab === 'unread') return !notification.read_at
    if (activeTab === 'needs-action') return needsAction(notification)
    return true
  })

  function openDestination(notification: Notification) {
    if (!notification.read_at) markAsRead.mutate(notification.id)
    const destination = destinationFor(notification, activeRole)
    if (destination) navigate(destination)
    setOpen(false)
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={`Notifications, ${unreadCount} unread`}
        className="role-notification-button"
      >
        <Bell aria-hidden="true" />
        {unreadCount > 0 && <span aria-hidden="true">{unreadCount}</span>}
      </PopoverTrigger>
          <PopoverContent align="end" aria-label="Notifications" className="notification-panel" collisionPadding={12} sideOffset={10}>
            <header className="notification-panel-header">
              <div>
                <h2>Notifications <span>{notifications.length}</span></h2>
              </div>
              <div className="notification-panel-header-actions">
                {unreadCount > 0 && (
                  <button className="notification-mark-all" onClick={() => markAllAsRead.mutate()} type="button">
                    <CheckCheck size={14} /> Mark all read
                  </button>
                )}
                <button aria-label="Close notifications" className="notification-close" onClick={() => setOpen(false)} type="button"><X size={17} /></button>
              </div>
            </header>

            {error && <p className="notification-empty" role="alert">{error.message}</p>}
            <Tabs className="min-h-0 gap-0" onValueChange={(value) => setActiveTab(value as NotificationTab)} value={activeTab}>
            <TabsList aria-label="Notification filters" className="mx-4 mb-3">
              {tabs.map((tab) => <TabsTrigger key={tab.id} value={tab.id}>{tab.label} <span className="text-muted-foreground">{counts[tab.id]}</span></TabsTrigger>)}
            </TabsList>
            <TabsContent className="notification-list" value={activeTab}>
              {filteredNotifications.length ? filteredNotifications.map((notification) => {
                const Icon = severityIcons[notification.severity]
                return (
                  <article className={`notification-item${!notification.read_at ? ' is-unread' : ''}`} key={notification.id}>
                    <span className={`notification-item-icon notification-item-icon--${severityStyles[notification.severity]}`}><Icon aria-hidden="true" size={16} /></span>
                    <div className="notification-item-content">
                      <div className="notification-item-meta">
                        <span>{notification.category.charAt(0) + notification.category.slice(1).toLowerCase().replaceAll('_', ' ')}</span>
                        <time>{prettyDateTime(notification.created_at)}</time>
                      </div>
                      <button className="notification-item-title" onClick={() => openDestination(notification)} type="button">
                        {notification.title}
                      </button>
                      <p>{notification.body}</p>
                      <div className="notification-item-actions">
                        {needsAction(notification) && <span className="notification-action-needed">Needs action</span>}
                        {notification.acknowledged_at && <span className="notification-action-complete"><Check size={12} /> Acknowledged</span>}
                        {needsAction(notification) && (
                          <button className="notification-acknowledge" onClick={() => acknowledge.mutate(notification.id)} type="button">Acknowledge</button>
                        )}
                        {!notification.read_at && (
                          <button className="notification-mark-read" onClick={() => markAsRead.mutate(notification.id)} type="button">Mark as read</button>
                        )}
                      </div>
                    </div>
                  </article>
                )
              }) : (
                <div className="notification-empty">
                  <Bell size={20} />
                  <strong>{activeTab === 'needs-action' ? 'You’re all caught up' : activeTab === 'unread' ? 'No unread notifications' : 'No notifications yet'}</strong>
                  <p>{activeTab === 'needs-action' ? 'There are no items waiting for action.' : 'New workspace updates will appear here.'}</p>
                </div>
              )}
            </TabsContent>
            </Tabs>
          </PopoverContent>
    </Popover>
  )
}
