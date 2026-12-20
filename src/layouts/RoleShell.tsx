import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ChevronRight, House, LogOut, Search, X } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { roleLabels, roleNavigation } from '@/config/roleNavigation'
import { api } from '@/lib/api'
import { roleBasePaths, type DemoRole } from '@/lib/roles'
import { canAccessRoute, getAccessRole } from '@/lib/permissions'
import NotificationCenter from '@/components/shared/NotificationCenter'
import { ForcedPageState } from '@/components/dev/ForcedPageState'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useDevPageStateStore } from '@/stores/devPageStateStore'
import { useRoleStore } from '@/stores/roleStore'

function LearnerProfileSwitcher() {
  const account = useLearnerPortalStore((state) => state.account)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const viewAccount = useLearnerPortalStore((state) => state.viewAccount)
  const viewLearner = useLearnerPortalStore((state) => state.viewLearner)
  if (account?.type !== 'parent') return null

  return (
    <label className="learner-profile-switcher">
      <span>Viewing</span>
      <select aria-label="Switch linked profile" onChange={(event) => event.target.value === 'account' ? viewAccount() : viewLearner(event.target.value)} value={viewingProfile === 'account' ? 'account' : account.learnerId}>
        <option value="account">Parent account</option>
        {account.learners.map((learner) => <option key={learner.id} value={learner.id}>{learner.name}</option>)}
      </select>
    </label>
  )
}

function ParentConsentBanner() {
  const account = useLearnerPortalStore((state) => state.account)
  const learnerId = account?.learnerId ?? ''
  const { data: links } = useQuery({
    queryKey: ['parent-links', learnerId],
    queryFn: () => api.getParentLinks(learnerId),
    enabled: account?.type === 'learner',
  })
  const answer = useMutation({
    mutationFn: ({ linkId, allow }: { linkId: string; allow: boolean }) =>
      allow ? api.allowParent(learnerId, linkId) : api.removeParent(learnerId, linkId),
  })
  const link = links?.find((item) => !item.consent_granted_by_learner)
  if (!link) return null

  return (
    <aside aria-label="Parent access request" className="learner-consent-banner" role="note">
      <div>
        <strong>A parent or guardian asked to see your records</strong>
        <p>If you agree, they can see your lessons, progress and payments, and book lessons for you. Your documents stay private.</p>
        {answer.error && <p role="alert">{answer.error.message}</p>}
      </div>
      <button disabled={answer.isPending} onClick={() => answer.mutate({ linkId: link.id, allow: true })} type="button">I agree</button>
      <button disabled={answer.isPending} onClick={() => answer.mutate({ linkId: link.id, allow: false })} type="button">Decline</button>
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
  const { data: allLearners } = useQuery({ queryKey: ['learners'], queryFn: api.getLearners, enabled: open })
  const learners = useMemo(() => (allLearners ?? []).filter((learner) =>
    !term || learner.name.toLowerCase().includes(term) || (phoneTerm.length > 0 && learner.phone.includes(phoneTerm)),
  ).slice(0, 6), [allLearners, phoneTerm, term])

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
  const user = useRoleStore((state) => state.user)
  const signOut = useRoleStore((state) => state.signOut)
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
  const isMobileRole = role === 'instructor' || role === 'learner'

  return (
    <div className={`role-shell role-shell--${role}${isMobileRole ? ' role-shell--mobile-app' : ' role-shell--desktop'}`}>
      {!isMobileRole && (
        <aside aria-label={`${roleLabels[role]} navigation`} className="role-sidebar">
          <Link aria-label="FirstGear home" className="role-brand" to="/">
            <img alt="" className="role-brand-mark" src="/logo-mark.png" />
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
            Pune workspace
          </div>
        </aside>
      )}

      <div className="role-workspace">
        <header className="role-topbar">
          <div className="role-topbar-title">
            {isMobileRole ? (
              <>
                <img alt="" className="role-brand-mark" src="/logo-mark.png" />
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
            <NotificationCenter />
            {!isMobileRole && (
              <div className="role-profile">
                <span aria-hidden="true">{user?.full_name.slice(0, 1)}</span>
                <div>
                  <strong>{user?.full_name}</strong>
                  <small>{roleLabels[role]}</small>
                </div>
              </div>
            )}
            <button aria-label="Sign out" className="role-notification-button" onClick={signOut} title="Sign out" type="button">
              <LogOut aria-hidden="true" />
            </button>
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
          {role === 'learner' && <ParentConsentBanner />}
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
