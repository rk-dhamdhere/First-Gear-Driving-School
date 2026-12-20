import { useEffect, useMemo, useRef, useState } from 'react'
import { Bell, ChevronRight, House, Search, X } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { roleLabels, roleNavigation, roleUnreadCounts } from '@/config/roleNavigation'
import { roleBasePaths, type DemoRole } from '@/lib/roles'
import { canAccessRoute, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { mockLearners } from '@/mocks/data'
import NotificationCenter from '@/components/shared/NotificationCenter'
import RoleSwitcher from '@/components/dev/RoleSwitcher'
import { ForcedPageState } from '@/components/dev/ForcedPageState'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useDevPageStateStore } from '@/stores/devPageStateStore'
import { useRoleStore } from '@/stores/roleStore'

function LearnerProfileSwitcher() {
  const account = useLearnerPortalStore((state) => state.account)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const setViewingProfile = useLearnerPortalStore((state) => state.setViewingProfile)
  const learner = account && isLearnerAuthorized(account, account.learnerId)
    ? mockLearners.find((item) => item.id === account.learnerId)
    : undefined
  if (!account || !learner || account.type !== 'parent') return null

  return (
    <label className="learner-profile-switcher">
      <span>Viewing</span>
      <select aria-label="Switch linked profile" onChange={(event) => setViewingProfile(event.target.value as 'account' | 'learner')} value={viewingProfile}>
        <option value="account">Parent account</option>
        <option value="learner">{learner.name}</option>
      </select>
    </label>
  )
}

function AdultLearnerConsentBanner() {
  const account = useLearnerPortalStore((state) => state.account)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const acceptedAt = useLearnerPortalStore((state) => account ? state.adultConsentByLearner[account.learnerId] : undefined)
  const acceptConsent = useLearnerPortalStore((state) => state.acceptAdultConsent)
  const learner = account && isLearnerAuthorized(account, account.learnerId)
    ? mockLearners.find((item) => item.id === account.learnerId)
    : undefined
  if (!learner || learner.age < 18 || viewingProfile !== 'learner' || acceptedAt) return null

  return (
    <aside aria-label="Adult learner consent" className="learner-consent-banner" role="note">
      <div>
        <strong>Adult learner privacy &amp; sharing</strong>
        <p>Your lesson progress and account details are available to you and authorized FirstGear staff. By continuing, you consent to use of your learner profile to provide these services.</p>
      </div>
      <button onClick={() => acceptConsent(learner.id)} type="button">I consent</button>
    </aside>
  )
}

function OfficerCommandPalette() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const term = query.trim().toLowerCase()
  const phoneTerm = term.replace(/\D/g, '')

  const pages = useMemo(() => roleNavigation.officer.filter((item) =>
    canAccessRoute('officer', `/officer/${item.segment}`)
      && (!term || item.label.toLowerCase().includes(term) || item.segment.includes(term)),
  ), [term])
  const learners = useMemo(() => mockLearners.map((learner, index) => {
    const digits = String(9000010000 + index)
    return { ...learner, phone: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`, phoneDigits: digits }
  }).filter((learner) =>
    !term || learner.name.toLowerCase().includes(term) || (phoneTerm.length > 0 && learner.phoneDigits.includes(phoneTerm)),
  ).slice(0, 6), [phoneTerm, term])

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setQuery('')
        setOpen((current) => !current)
      } else if (event.key === 'Escape') {
        setOpen(false)
        setQuery('')
        setActiveIndex(0)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  function closePalette() {
    setOpen(false)
    setQuery('')
    setActiveIndex(0)
  }

  function goToPage(segment: string) {
    navigate(`/officer/${segment}`)
    closePalette()
  }

  function goToLearner(id: string) {
    navigate(`/officer/learners?learner=${encodeURIComponent(id)}`)
    closePalette()
  }

  return (
    <>
      <button aria-label="Open command palette" className="officer-command-trigger" onClick={() => { setQuery(''); setActiveIndex(0); setOpen(true) }} type="button">
        <Search aria-hidden="true" size={16} /><span>Search</span><kbd>Ctrl K / ⌘ K</kbd>
      </button>
      {open && (
        <div className="officer-command-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closePalette() }}>
          <section aria-label="Command palette" aria-modal="true" className="officer-command-palette" role="dialog">
            <header>
              <Search aria-hidden="true" size={18} />
              <input
                aria-label="Search officer workspace"
                onChange={(event) => { setQuery(event.target.value); setActiveIndex(0) }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    setActiveIndex((index) => Math.min(index + 1, Math.max(pages.length + learners.length - 1, 0)))
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault()
                    setActiveIndex((index) => Math.max(index - 1, 0))
                  } else if (event.key === 'Enter' && pages.length + learners.length > 0) {
                    event.preventDefault()
                    if (activeIndex < pages.length) goToPage(pages[activeIndex].segment)
                    else goToLearner(learners[activeIndex - pages.length].id)
                  }
                }}
                placeholder="Search pages, learners, phone numbers…"
                ref={inputRef}
                value={query}
              />
              <kbd>ESC</kbd>
              <button aria-label="Close command palette" onClick={closePalette} type="button"><X size={17} /></button>
            </header>
            <div className="officer-command-results">
              {pages.length > 0 && <>
                <p className="officer-command-group-title">WORKSPACE</p>
                {pages.map((item) => {
                  const Icon = item.icon
                  const index = pages.indexOf(item)
                  return <button aria-current={activeIndex === index ? 'true' : undefined} className={`officer-command-result${activeIndex === index ? ' is-active' : ''}`} key={item.segment} onClick={() => goToPage(item.segment)} type="button"><Icon aria-hidden="true" size={16} /><span>{item.label}</span><kbd>Page</kbd></button>
                })}
              </>}
              {learners.length > 0 && <>
                <p className="officer-command-group-title">LEARNERS</p>
                {learners.map((learner, learnerIndex) => {
                  const index = pages.length + learnerIndex
                  return <button aria-current={activeIndex === index ? 'true' : undefined} className={`officer-command-result${activeIndex === index ? ' is-active' : ''}`} key={learner.id} onClick={() => goToLearner(learner.id)} type="button"><span className="officer-command-avatar">{learner.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><span>{learner.name}<small>{learner.phone}</small></span><ChevronRight aria-hidden="true" size={15} /></button>
                })}
              </>}
              {!pages.length && !learners.length && <p className="officer-command-empty">No pages or learners match “{query}”.</p>}
            </div>
            <footer><span><kbd>↵</kbd> Select a result</span><span><kbd>ESC</kbd> Close</span></footer>
          </section>
        </div>
      )}
    </>
  )
}

function RoleShell({ role }: { role: DemoRole }) {
  const { pathname } = useLocation()
  const forcedPageState = useDevPageStateStore((state) => state.state)
  const setActiveRole = useRoleStore((state) => state.setActiveRole)
  const accountType = useLearnerPortalStore((state) => state.account?.type)
  const accessRole = getAccessRole(role, accountType)
  const basePath = roleBasePaths[role]
  const navigation = roleNavigation[role].filter((item, index) => {
    const itemPath = (role === 'owner' || role === 'instructor' || role === 'learner') && index === 0
      ? `${basePath}/${item.segment}`
      : index === 0 ? basePath : `${basePath}/${item.segment}`
    return canAccessRoute(accessRole, itemPath)
  })
  const currentPage = navigation.find((item, index) => {
    const itemPath = (role === 'owner' || role === 'instructor' || role === 'learner') && index === 0 ? `${basePath}/${item.segment}` : index === 0 ? basePath : `${basePath}/${item.segment}`
    return pathname === itemPath || (index !== 0 && pathname.startsWith(`${itemPath}/`)) || (role === 'instructor' && index === 0 && pathname === basePath)
  }) ?? navigation[0]
  const currentPageLabel = role === 'learner' && pathname === basePath ? 'Home' : currentPage.label
  const mobileNavigation = role === 'learner'
    ? [{ label: 'Home', segment: '', icon: House }, ...navigation]
    : navigation
  const unreadCount = roleUnreadCounts[role]
  const isMobileRole = role === 'instructor' || role === 'learner'

  return (
    <div className={`role-shell role-shell--${role}${isMobileRole ? ' role-shell--mobile-app' : ' role-shell--desktop'}`}>
      {import.meta.env.DEV && <RoleSwitcher />}
      {!isMobileRole && (
        <aside aria-label={`${roleLabels[role]} navigation`} className="role-sidebar">
          <Link aria-label="FirstGear home" className="role-brand" to="/">
            <span aria-hidden="true">FG</span>
            <strong>FirstGear</strong>
          </Link>
          <p className="role-sidebar-label">WORKSPACE</p>
          <nav aria-label="Workspace">
            {navigation.map((item, index) => {
              const Icon = item.icon
              const to = role === 'owner' && index === 0 ? `${basePath}/${item.segment}` : index === 0 ? basePath : `${basePath}/${item.segment}`
              return (
                <NavLink
                  className={({ isActive }) => `role-nav-link${isActive ? ' is-active' : ''}`}
                  end={index === 0}
                  key={item.segment}
                  onClick={() => setActiveRole(role)}
                  to={to}
                >
                  <Icon aria-hidden="true" />
                  <span>{item.label}</span>
                  {index === 0 && <ChevronRight aria-hidden="true" className="role-nav-chevron" />}
                </NavLink>
              )
            })}
          </nav>
          <div className="role-sidebar-footer">
            <span className="role-live-dot" />
            Pune workspace · Demo
          </div>
        </aside>
      )}

      <div className="role-workspace">
        <header className="role-topbar">
          <div className="role-topbar-title">
            {isMobileRole ? (
              <>
                <span className="role-brand-mark" aria-hidden="true">FG</span>
                <div>
                  <span className="role-mobile-role">{roleLabels[role]} app</span>
                  <strong>{currentPageLabel}</strong>
                </div>
              </>
            ) : (
              <>
                <span className="role-breadcrumb">FirstGear</span>
                <ChevronRight aria-hidden="true" />
                <strong>{currentPage.label}</strong>
              </>
            )}
          </div>
          <div className="role-topbar-actions">
            {role === 'officer' && <OfficerCommandPalette />}
            {role === 'learner' && <LearnerProfileSwitcher />}
            {role === 'officer' || role === 'owner'
              ? <NotificationCenter />
              : (
                <button
                  aria-label={`Notifications, ${unreadCount} unread`}
                  className="role-notification-button"
                  disabled
                  title="Notifications panel coming soon"
                  type="button"
                >
                  <Bell aria-hidden="true" />
                  <span aria-hidden="true">{unreadCount}</span>
                </button>
              )}
            {!isMobileRole && (
              <div className="role-profile">
                <span aria-hidden="true">{roleLabels[role].slice(0, 1)}</span>
                <div>
                  <strong>{roleLabels[role]}</strong>
                  <small>Pune team</small>
                </div>
              </div>
            )}
          </div>
        </header>

        {!isMobileRole && (
          <nav aria-label="Workspace sections" className="role-compact-nav">
            {navigation.map((item, index) => {
              const Icon = item.icon
              const to = index === 0 ? basePath : `${basePath}/${item.segment}`
              return (
                <NavLink
                  className={({ isActive }) => `role-compact-nav-link${isActive ? ' is-active' : ''}`}
                  end={index === 0}
                  key={item.segment}
                  onClick={() => setActiveRole(role)}
                  to={to}
                >
                  <Icon aria-hidden="true" />
                  {item.label}
                </NavLink>
              )
            })}
          </nav>
        )}

        <main className="role-main" id="role-main">
          {role === 'learner' && <AdultLearnerConsentBanner />}
          {forcedPageState === 'normal' ? <Outlet /> : <ForcedPageState />}
        </main>

        {isMobileRole && (
          <nav aria-label="Main tabs" className="role-bottom-tabs">
            {mobileNavigation.map((item, index) => {
              const Icon = item.icon
              const isLearnerHome = role === 'learner' && item.segment === ''
              const isInstructorHome = role === 'instructor' && index === 0 && pathname === basePath
              const to = isLearnerHome ? basePath : (role === 'instructor' || role === 'learner') && index === 0 ? `${basePath}/${item.segment}` : index === 0 ? basePath : `${basePath}/${item.segment}`
              return (
                <NavLink
                  className={({ isActive }) => `role-bottom-tab${isActive || isInstructorHome ? ' is-active' : ''}`}
                  end={isLearnerHome || index === 0}
                  key={item.segment}
                  onClick={() => setActiveRole(role)}
                  to={to}
                >
                  <Icon aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              )
            })}
          </nav>
        )}
      </div>
    </div>
  )
}

export default RoleShell
