import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Banknote,
  Bell,
  CalendarClock,
  CarFront,
  Check,
  CheckCheck,
  FileCheck2,
  RotateCw,
  ShieldAlert,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { DemoRole } from '@/lib/roles'
import {
  useNotificationStore,
  type AppNotification,
  type NotificationKind,
} from '@/stores/notificationStore'
import { useRoleStore } from '@/stores/roleStore'
import '@/styles/notification-center.css'

type NotificationTab = 'all' | 'unread' | 'needs-action'

const tabs: { id: NotificationTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'needs-action', label: 'Needs action' },
]

const kindLabels: Record<NotificationKind, string> = {
  'll-expiring': 'LL EXPIRING',
  'unpaid-balance': 'PAYMENT DUE',
  'pending-verification': 'VERIFICATION',
  breakdown: 'BREAKDOWN',
  'upcoming-test': 'UPCOMING TEST',
  'automation-failed': 'AUTOMATION',
}

const kindIcons: Record<NotificationKind, LucideIcon> = {
  'll-expiring': ShieldAlert,
  'unpaid-balance': Banknote,
  'pending-verification': FileCheck2,
  breakdown: CarFront,
  'upcoming-test': CalendarClock,
  'automation-failed': AlertTriangle,
}

function visibleToRole(notification: AppNotification, role: DemoRole) {
  return notification.roles.includes(role)
}

export default function NotificationCenter() {
  const activeRole = useRoleStore((state) => state.activeRole)
  const notifications = useNotificationStore((state) => state.notifications)
  const markAsRead = useNotificationStore((state) => state.markAsRead)
  const markAllAsRead = useNotificationStore((state) => state.markAllAsRead)
  const acknowledge = useNotificationStore((state) => state.acknowledge)
  const retryAutomation = useNotificationStore((state) => state.retryAutomation)
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<NotificationTab>('all')

  const roleNotifications = useMemo(
    () => notifications.filter((notification) => visibleToRole(notification, activeRole)),
    [activeRole, notifications],
  )
  const unreadCount = roleNotifications.filter((notification) => notification.unread).length
  const counts: Record<NotificationTab, number> = {
    all: roleNotifications.length,
    unread: unreadCount,
    'needs-action': roleNotifications.filter((notification) => notification.needsAction).length,
  }
  const filteredNotifications = roleNotifications.filter((notification) => {
    if (activeTab === 'unread') return notification.unread
    if (activeTab === 'needs-action') return notification.needsAction
    return true
  })

  useEffect(() => {
    if (!open) return undefined
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (activeRole !== 'officer' && activeRole !== 'owner') return null

  function openDestination(notification: AppNotification) {
    markAsRead(notification.id)
    const destination = notification.destinations[activeRole]
    if (destination) navigate(destination)
    setOpen(false)
  }

  return (
    <div className="notification-center">
      <button
        aria-expanded={open}
        aria-label={`Notifications, ${unreadCount} unread`}
        className="role-notification-button"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <Bell aria-hidden="true" />
        {unreadCount > 0 && <span aria-hidden="true">{unreadCount}</span>}
      </button>
      {open && (
        <div className="notification-center-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
          <section aria-label="Notifications" className="notification-panel" role="dialog">
            <header className="notification-panel-header">
              <div>
                <p>WORKSPACE UPDATES</p>
                <h2>Notifications <span>{roleNotifications.length}</span></h2>
              </div>
              <div className="notification-panel-header-actions">
                {unreadCount > 0 && (
                  <button className="notification-mark-all" onClick={() => markAllAsRead(activeRole)} type="button">
                    <CheckCheck size={14} /> Mark all read
                  </button>
                )}
                <button aria-label="Close notifications" className="notification-close" onClick={() => setOpen(false)} type="button"><X size={17} /></button>
              </div>
            </header>

            <div aria-label="Notification filters" className="notification-tabs" role="tablist">
              {tabs.map((tab) => (
                <button
                  aria-selected={activeTab === tab.id}
                  className={activeTab === tab.id ? 'is-active' : ''}
                  id={`notification-tab-${tab.id}`}
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  role="tab"
                  type="button"
                >
                  {tab.label}<span>{counts[tab.id]}</span>
                </button>
              ))}
            </div>

            <div aria-labelledby={`notification-tab-${activeTab}`} className="notification-list" role="tabpanel">
              {filteredNotifications.length ? filteredNotifications.map((notification) => {
                const Icon = kindIcons[notification.kind]
                return (
                  <article className={`notification-item${notification.unread ? ' is-unread' : ''}`} key={notification.id}>
                    <span className={`notification-item-icon notification-item-icon--${notification.kind}`}><Icon aria-hidden="true" size={16} /></span>
                    <div className="notification-item-content">
                      <div className="notification-item-meta">
                        <span>{kindLabels[notification.kind]}</span>
                        <time>{notification.time}</time>
                      </div>
                      <button className="notification-item-title" onClick={() => openDestination(notification)} type="button">
                        {notification.title}
                      </button>
                      <p>{notification.description}</p>
                      <div className="notification-item-actions">
                        {notification.needsAction && <span className="notification-action-needed">Needs action</span>}
                        {notification.acknowledged && <span className="notification-action-complete"><Check size={12} /> Acknowledged</span>}
                        {notification.retryQueued && <span className="notification-action-complete"><Check size={12} /> Retry queued · demo</span>}
                        {notification.kind === 'automation-failed' && !notification.retryQueued && (
                          <button
                            className="notification-retry"
                            onClick={() => retryAutomation(notification.id)}
                            type="button"
                          >
                            <RotateCw size={13} /> Retry
                          </button>
                        )}
                        {notification.needsAction && notification.kind !== 'automation-failed' && (
                          <button className="notification-acknowledge" onClick={() => acknowledge(notification.id)} type="button">Acknowledge</button>
                        )}
                        {notification.unread && (
                          <button className="notification-mark-read" onClick={() => markAsRead(notification.id)} type="button">Mark as read</button>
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
            </div>
            <footer className="notification-panel-footer">Showing updates for {activeRole === 'officer' ? 'Officer' : 'Owner'} workspace</footer>
          </section>
        </div>
      )}
    </div>
  )
}
