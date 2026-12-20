import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ChevronRight, House, LogOut, Search } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { roleLabels, roleNavigation } from '@/config/roleNavigation'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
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
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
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
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  function goTo(path: string) {
    navigate(path)
    setOpen(false)
  }

  return (
    <>
      <button aria-label="Open command palette" className="officer-command-trigger" onClick={() => { setQuery(''); setOpen(true) }} type="button">
        <Search aria-hidden="true" size={16} /><span>Search</span><kbd>Ctrl K</kbd>
      </button>
      <CommandDialog className="top-[18%] translate-y-0 sm:max-w-xl" description="Search pages, learners and phone numbers" onOpenChange={setOpen} open={open} shouldFilter={false} showCloseButton={false} title="Search the office workspace">
        <CommandInput onValueChange={setQuery} placeholder="Search pages, learners, phone numbers…" value={query} />
        <CommandList>
          <CommandEmpty>No pages or learners match “{query}”.</CommandEmpty>
          {pages.length > 0 && <CommandGroup heading="Pages">
            {pages.map(({ icon: Icon, label, segment }) => <CommandItem key={segment} onSelect={() => goTo(`/officer/${segment}`)} value={`page-${segment}`}><Icon aria-hidden="true" />{label}</CommandItem>)}
          </CommandGroup>}
          {learners.length > 0 && <CommandGroup heading="Learners">
            {learners.map((learner) => <CommandItem key={learner.id} onSelect={() => goTo(`/officer/learners?learner=${encodeURIComponent(learner.id)}`)} value={learner.id}>{learner.name}<span className="ml-auto text-muted-foreground">{learner.phone}</span></CommandItem>)}
          </CommandGroup>}
        </CommandList>
      </CommandDialog>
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
                </NavLink>
              )
            })}
          </nav>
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
