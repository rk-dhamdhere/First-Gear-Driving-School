import { useMemo, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  History,
  Plus,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useAudit } from '@/hooks/useAudit'
import { api } from '@/lib/api'
import { Can } from '@/components/shared/Can'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'
import type { MockInstructor } from '@/mocks/types'

type PayrollStatus = 'Draft' | 'Approved' | 'Finalized'
type StaffRole = 'Owner' | 'Officer' | 'Instructor'
type ReviewDecision = 'Approved' | 'Rejected'
type PayrollEntry = {
  id: string
  date: string
  category: 'Teaching' | 'RTO duty' | 'Simulator / breakdown waiting' | 'Overtime exception'
  hours: number
  reason: string
  approver: string
}
type PayrollRecord = {
  instructor: MockInstructor
  teachingHours: number
  rtoHours: number
  waitingHours: number
  rate: number
  entries: PayrollEntry[]
  initialStatus: PayrollStatus
}
type StaffUser = {
  id: string
  name: string
  email: string
  role: StaffRole
  status: 'Active' | 'Invite pending'
}
type AuditEntry = {
  id: number
  name: string
  email: string
  from: StaffRole
  to: StaffRole
  at: Date
}

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const emptyInstructors: MockInstructor[] = []
const periods = [
  { value: '2026-12', label: 'December 2026' },
  { value: '2026-11', label: 'November 2026' },
  { value: '2026-10', label: 'October 2026' },
]
const roleOptions: StaffRole[] = ['Owner', 'Officer', 'Instructor']
const rtoHours = [3, 0, 5, 2, 0, 4, 1.5, 0, 3, 2]
const waitingHours = [1, 2.5, 0, 3, 1, 0, 2, 1.5, 0, 2.5]
const statusSeeds: PayrollStatus[] = ['Draft', 'Approved', 'Finalized']

function periodDate(period: string, day: number) {
  const [year, month] = period.split('-').map(Number)
  const lastDay = new Date(year, month, 0).getDate()
  return `${period}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00`))
}

function emailFor(name: string) {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')}@firstgear.demo`
}

function makePayroll(instructors: MockInstructor[], period: string): PayrollRecord[] {
  return instructors.map((instructor, index) => {
    const teachingHours = 18 + ((index * 3) % 12)
    const rto = rtoHours[index % rtoHours.length]
    const waiting = waitingHours[index % waitingHours.length]
    const rate = 350 + (index % 5) * 50
    const entries: PayrollEntry[] = [{
      id: `${instructor.id}-teaching`,
      date: periodDate(period, 4 + index),
      category: 'Teaching',
      hours: teachingHours,
      reason: 'Completed lessons; attendance reconciled',
      approver: 'Attendance sync',
    }]
    if (rto > 0) entries.push({
      id: `${instructor.id}-rto`,
      date: periodDate(period, 11 + index),
      category: 'RTO duty',
      hours: rto,
      reason: 'Learner test-day practice and RTO support',
      approver: 'RTO coordinator',
    })
    if (waiting > 0) entries.push({
      id: `${instructor.id}-waiting`,
      date: periodDate(period, 17 + index),
      category: 'Simulator / breakdown waiting',
      hours: waiting,
      reason: index % 2 === 0 ? 'Simulator session supervision' : 'Vehicle breakdown standby',
      approver: 'Shift supervisor',
    })
    if (index % 3 === 0) entries.push({
      id: `${instructor.id}-overtime`,
      date: periodDate(period, 22 + index),
      category: 'Overtime exception',
      hours: 1.5 + (index % 2),
      reason: index === 6 ? 'Extended breakdown recovery cover' : 'Teaching time exceeded scheduled shift',
      approver: 'Owner approval needed',
    })
    return {
      instructor,
      teachingHours,
      rtoHours: rto,
      waitingHours: waiting,
      rate,
      entries,
      initialStatus: statusSeeds[index % statusSeeds.length],
    }
  })
}

function initialUsers(instructors: MockInstructor[]): StaffUser[] {
  return [
    { id: 'owner-priya', name: 'Priya Deshmukh', email: 'priya.deshmukh@firstgear.demo', role: 'Owner', status: 'Active' },
    { id: 'officer-ananya', name: 'Ananya Kulkarni', email: 'ananya.kulkarni@firstgear.demo', role: 'Officer', status: 'Active' },
    ...instructors.map((instructor) => ({
      id: instructor.id,
      name: instructor.name,
      email: emailFor(instructor.name),
      role: 'Instructor' as const,
      status: 'Active' as const,
    })),
  ]
}

function PayrollStatusBadge({ status }: { status: PayrollStatus }) {
  return <span className={`owner-payroll-status owner-payroll-status--${status.toLowerCase()}`}>{status}</span>
}

export default function OwnerPayrollPage() {
  const audit = useAudit()
  const instructorsQuery = useQuery({ queryKey: ['owner-payroll-instructors'], queryFn: api.getInstructors, staleTime: 30_000 })
  const [period, setPeriod] = useState(periods[0].value)
  const [activeTab, setActiveTab] = useState<'payroll' | 'staff'>('payroll')
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [reviewDecisions, setReviewDecisions] = useState<Record<string, { decision: ReviewDecision; reason?: string }>>({})
  const [statusOverrides, setStatusOverrides] = useState<Record<string, PayrollStatus>>({})
  const [notice, setNotice] = useState('')
  const [reviewTarget, setReviewTarget] = useState<{ record: PayrollRecord; entry: PayrollEntry } | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [roleOverrides, setRoleOverrides] = useState<Record<string, StaffRole>>({})
  const [invitedUsers, setInvitedUsers] = useState<StaffUser[]>([])
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteName, setInviteName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<StaffRole>('Instructor')

  const instructors = instructorsQuery.data ?? emptyInstructors
  const payroll = useMemo(() => makePayroll(instructors, period), [instructors, period])
  const staff = useMemo(() => initialUsers(instructors), [instructors])
  const allUsers = [...staff, ...invitedUsers]
  const pendingReviews = payroll.flatMap((record) => record.entries
    .filter((entry) => entry.category === 'Overtime exception' && !reviewDecisions[`${period}:${entry.id}`])
    .map((entry) => ({ record, entry })))
  const teachingTotal = payroll.reduce((sum, record) => sum + record.teachingHours, 0)
  const payableTotal = payroll.reduce((sum, record) => {
    const baseHours = record.teachingHours + record.rtoHours + record.waitingHours
    const approvedExceptions = record.entries
      .filter((entry) => entry.category === 'Overtime exception' && reviewDecisions[`${period}:${entry.id}`]?.decision === 'Approved')
      .reduce((hours, entry) => hours + entry.hours, 0)
    return sum + (baseHours + approvedExceptions) * record.rate
  }, 0)

  const pageState = (instructorsQuery.isPending || instructorsQuery.isError || !instructorsQuery.data) && <PageQueryState
    className="owner-payroll-page"
    error={instructorsQuery.isError || !instructorsQuery.data ? instructorsQuery.error ?? new Error('Payroll data is unavailable.') : undefined}
    errorTitle="Could not load payroll"
    isPending={instructorsQuery.isPending}
    loadingLabel="Loading payroll"
    onRetry={() => { void instructorsQuery.refetch() }}
  />
  if (pageState) return pageState

  function setDecision(entry: PayrollEntry, decision: ReviewDecision, reason?: string) {
    setReviewDecisions((current) => ({ ...current, [`${period}:${entry.id}`]: { decision, reason } }))
    const instructor = reviewTarget?.record.instructor
    audit({
      action: `Payroll exception ${decision.toLowerCase()}`,
      entityType: 'payroll-exception',
      entityId: `${period}:${entry.id}`,
      entityLabel: instructor ? `${instructor.name} · ${entry.category}` : entry.category,
      before: null,
      after: { decision, hours: entry.hours, period },
      reason: reason ?? `${entry.category} reviewed by owner.`,
    })
    setNotice(`${entry.category} for ${reviewTarget?.record.instructor.name ?? 'instructor'} ${decision.toLowerCase()}.`)
    setReviewTarget(null)
    setRejectReason('')
  }

  function updateRole(user: StaffUser, role: StaffRole) {
    const currentRole = roleOverrides[user.id] ?? user.role
    if (currentRole === role) return
    setRoleOverrides((current) => ({ ...current, [user.id]: role }))
    audit({
      action: 'Staff role changed',
      entityType: 'staff',
      entityId: user.id,
      entityLabel: user.name,
      before: { role: currentRole },
      after: { role },
      reason: 'Workspace role updated by owner.',
    })
    setAuditLog((current) => [{ id: Date.now(), name: user.name, email: user.email, from: currentRole, to: role, at: new Date() }, ...current])
  }

  function inviteUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = inviteEmail.trim().toLowerCase()
    if (allUsers.some((user) => user.email.toLowerCase() === email)) {
      setNotice('A user with this email already exists.')
      return
    }
    const newUser: StaffUser = {
      id: `invite-${Date.now()}`,
      name: inviteName.trim(),
      email,
      role: inviteRole,
      status: 'Invite pending',
    }
    setInvitedUsers((current) => [...current, newUser])
    setInviteOpen(false)
    setInviteName('')
    setInviteEmail('')
    setInviteRole('Instructor')
    setNotice(`Demo invite prepared for ${newUser.email}.`)
  }

  function approvePayroll(record: PayrollRecord) {
    const hasPending = record.entries.some((entry) => entry.category === 'Overtime exception' && !reviewDecisions[`${period}:${entry.id}`])
    if (hasPending) return
    const rowKey = `${period}:${record.instructor.id}`
    const currentStatus = statusOverrides[rowKey] ?? record.initialStatus
    setStatusOverrides((current) => ({ ...current, [`${period}:${record.instructor.id}`]: 'Approved' }))
    audit({
      action: 'Payroll approved',
      entityType: 'payroll',
      entityId: rowKey,
      entityLabel: `${record.instructor.name} · ${period}`,
      before: { status: currentStatus },
      after: { status: 'Approved' },
      reason: 'Payroll approved by owner after required reviews.',
    })
    setNotice(`${record.instructor.name}'s payroll approved.`)
  }

  function finalizePayroll() {
    if (pendingReviews.length) return
    payroll.forEach((record) => {
      const rowKey = `${period}:${record.instructor.id}`
      const currentStatus = statusOverrides[rowKey] ?? record.initialStatus
      if (currentStatus === 'Finalized') return
      audit({
        action: 'Payroll finalized',
        entityType: 'payroll',
        entityId: rowKey,
        entityLabel: `${record.instructor.name} · ${period}`,
        before: { status: currentStatus },
        after: { status: 'Finalized' },
        reason: 'Payroll period finalized by owner.',
      })
    })
    setStatusOverrides((current) => ({
      ...current,
      ...Object.fromEntries(payroll.map((record) => [`${period}:${record.instructor.id}`, 'Finalized'])),
    }))
    setNotice(`${periods.find((item) => item.value === period)?.label} payroll finalized.`)
  }

  const summary = activeTab === 'payroll'
    ? <div className="owner-payroll-summary">
      <article><span className="owner-payroll-summary-icon"><Wallet size={16} /></span><div><small>Estimated payable</small><strong>{currency.format(payableTotal)}</strong><span>Approved entries and exceptions</span></div></article>
      <article><span className="owner-payroll-summary-icon owner-payroll-summary-icon--blue"><Clock3 size={16} /></span><div><small>Approved teaching hours</small><strong>{teachingTotal.toFixed(1)} hrs</strong><span>{payroll.length} instructors this period</span></div></article>
      <article className={pendingReviews.length ? 'has-pending-review' : 'is-reviewed'}><span className="owner-payroll-summary-icon owner-payroll-summary-icon--amber">{pendingReviews.length ? <AlertTriangle size={16} /> : <CircleCheck size={16} />}</span><div><small>Owner review needed</small><strong>{pendingReviews.length} items</strong><span>{pendingReviews.length ? 'Overtime and exceptions' : 'All flagged items reviewed'}</span></div></article>
    </div>
    : null

  return (
    <main className="owner-payroll-page">
      <header className="owner-payroll-heading">
        <div><p className="owner-payroll-eyebrow">OWNER WORKSPACE / PEOPLE</p><h1>Payroll &amp; Staff</h1><p>Review instructor time, approve exceptions, and manage workspace access.</p></div>
        <span className="owner-payroll-demo-tag"><CalendarDays size={13} />Illustrative demo data</span>
      </header>

      <nav className="owner-payroll-tabs" aria-label="Payroll and staff sections">
        <button type="button" className={activeTab === 'payroll' ? 'is-active' : ''} aria-current={activeTab === 'payroll' ? 'page' : undefined} onClick={() => setActiveTab('payroll')}><Wallet size={15} />Payroll</button>
        <button type="button" className={activeTab === 'staff' ? 'is-active' : ''} aria-current={activeTab === 'staff' ? 'page' : undefined} onClick={() => setActiveTab('staff')}><Users size={15} />Staff &amp; Roles</button>
      </nav>

      {notice && <div className="owner-payroll-notice" role="status"><Check size={15} /><span>{notice}</span><button aria-label="Dismiss update" type="button" onClick={() => setNotice('')}><X size={15} /></button></div>}

      {activeTab === 'payroll' ? <Can action="owner.payroll.view" fallback={<PermissionDenied description="Payroll hours, rates, and totals are restricted to owner accounts." title="Payroll data restricted" />}><>
        <section className="owner-payroll-toolbar">
          <label><CalendarDays size={15} /><span>Payroll period</span><select aria-label="Payroll period" value={period} onChange={(event) => setPeriod(event.target.value)}>{periods.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><ChevronDown size={14} /></label>
          <div className="owner-payroll-finalize-wrap">
            {pendingReviews.length > 0 && <span className="owner-payroll-review-count"><AlertTriangle size={13} />{pendingReviews.length} to review</span>}
            <Can action="owner.payroll.approve"><button type="button" className="owner-payroll-finalize" disabled={pendingReviews.length > 0 || payroll.length === 0} onClick={finalizePayroll}><Check size={15} />Finalize payroll</button></Can>
          </div>
        </section>
        {summary}
        <section className="owner-payroll-table-card">
          <header className="owner-payroll-card-heading"><div><h2>Instructor payroll</h2><p>Expand a row to inspect time entries and resolve owner approvals.</p></div><span>{payroll.length} instructors</span></header>
          <div className="owner-payroll-table-scroll">
            <table className="owner-payroll-table">
              <thead><tr><th>Instructor</th><th>Approved teaching</th><th>RTO duty</th><th>Simulator / waiting</th><th>Rate snapshot</th><th>Total</th><th>Status</th><th aria-label="Expand row" /></tr></thead>
              <tbody>{payroll.map((record) => {
                const rowKey = `${period}:${record.instructor.id}`
                const isExpanded = expandedIds.has(record.instructor.id)
                const status = statusOverrides[rowKey] ?? record.initialStatus
                const approvedExceptions = record.entries
                  .filter((entry) => entry.category === 'Overtime exception' && reviewDecisions[`${period}:${entry.id}`]?.decision === 'Approved')
                  .reduce((hours, entry) => hours + entry.hours, 0)
                const total = (record.teachingHours + record.rtoHours + record.waitingHours + approvedExceptions) * record.rate
                const hasPending = record.entries.some((entry) => entry.category === 'Overtime exception' && !reviewDecisions[`${period}:${entry.id}`])
                return <PayrollRow
                  key={record.instructor.id}
                  record={record}
                  status={status}
                  total={total}
                  expanded={isExpanded}
                  reviewDecisions={reviewDecisions}
                  period={period}
                  hasPending={hasPending}
                  onToggle={() => setExpandedIds((current) => {
                    const next = new Set(current)
                    if (next.has(record.instructor.id)) next.delete(record.instructor.id)
                    else next.add(record.instructor.id)
                    return next
                  })}
                  onReview={(entry) => { setReviewTarget({ record, entry }); setRejectReason('') }}
                  onApprove={() => approvePayroll(record)}
                />
              })}{!payroll.length && <tr><td colSpan={8}><EmptyState description="There are no instructor payroll records for this period." title="No payroll records" /></td></tr>}</tbody>
              <tfoot><tr><td colSpan={5}>Period total · {periods.find((item) => item.value === period)?.label}</td><td>{currency.format(payableTotal)}</td><td colSpan={2}>{pendingReviews.length ? `${pendingReviews.length} approval${pendingReviews.length === 1 ? '' : 's'} outstanding` : 'All items reviewed'}</td></tr></tfoot>
            </table>
          </div>
        </section>
      </></Can> : <Can action="staff.roles.manage" fallback={<PermissionDenied description="Staff roles can only be managed by an owner." title="Staff access restricted" />}><StaffTab
        users={allUsers}
        roleOverrides={roleOverrides}
        auditLog={auditLog}
        onChangeRole={updateRole}
        onInvite={() => setInviteOpen(true)}
      /></Can>}

      <p className="owner-payroll-footnote">Payroll figures and staff actions are local demo state; no payment or invitation is sent.</p>

      {reviewTarget && <div className="owner-payroll-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReviewTarget(null) }}>
        <section className="owner-payroll-modal" role="dialog" aria-modal="true" aria-labelledby="owner-review-title">
          <header><div><p className="owner-payroll-eyebrow">OWNER APPROVAL</p><h2 id="owner-review-title">Review time exception</h2></div><button type="button" aria-label="Close review dialog" onClick={() => setReviewTarget(null)}><X size={17} /></button></header>
          <div className="owner-review-detail"><AlertTriangle size={17} /><div><strong>{reviewTarget.record.instructor.name} · {reviewTarget.entry.hours} hrs</strong><span>{reviewTarget.entry.reason}</span><small>{formatDate(reviewTarget.entry.date)} · {reviewTarget.entry.category}</small></div></div>
          <p className="owner-payroll-modal-copy">Approving adds these hours to the payroll total at the instructor’s rate snapshot. Rejected time is excluded and recorded with your reason.</p>
          <div className="owner-review-actions"><button type="button" className="owner-review-reject" onClick={() => setRejectReason((current) => current || 'Not approved after owner review')}>Reject</button><button type="button" className="owner-review-approve" onClick={() => setDecision(reviewTarget.entry, 'Approved')}><Check size={15} />Approve exception</button></div>
          {rejectReason && <form className="owner-reject-reason" onSubmit={(event) => { event.preventDefault(); setDecision(reviewTarget.entry, 'Rejected', rejectReason.trim()) }}><label htmlFor="owner-reject-reason">Reason for rejection</label><textarea id="owner-reject-reason" required minLength={4} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} autoFocus /><button type="submit" className="owner-review-reject-confirm">Confirm rejection</button></form>}
        </section>
      </div>}

      {inviteOpen && <div className="owner-payroll-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setInviteOpen(false) }}>
        <form className="owner-payroll-modal owner-invite-modal" aria-labelledby="owner-invite-title" onSubmit={inviteUser}>
          <header><div><p className="owner-payroll-eyebrow">STAFF ACCESS</p><h2 id="owner-invite-title">Invite user</h2></div><button type="button" aria-label="Close invite dialog" onClick={() => setInviteOpen(false)}><X size={17} /></button></header>
          <label>Name<input required autoFocus value={inviteName} onChange={(event) => setInviteName(event.target.value)} placeholder="e.g. Rohan Mehta" /></label>
          <label>Email<input required type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="name@example.com" /></label>
          <label>Role<select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as StaffRole)}>{roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}</select></label>
          <p>Demo only: this adds a pending invite to the local staff list; no email is sent.</p>
          <footer><button type="button" className="owner-invite-cancel" onClick={() => setInviteOpen(false)}>Cancel</button><button type="submit" className="owner-review-approve"><Plus size={15} />Create invite</button></footer>
        </form>
      </div>}
    </main>
  )
}

function PayrollRow({
  record,
  status,
  total,
  expanded,
  reviewDecisions,
  period,
  hasPending,
  onToggle,
  onReview,
  onApprove,
}: {
  record: PayrollRecord
  status: PayrollStatus
  total: number
  expanded: boolean
  reviewDecisions: Record<string, { decision: ReviewDecision; reason?: string }>
  period: string
  hasPending: boolean
  onToggle: () => void
  onReview: (entry: PayrollEntry) => void
  onApprove: () => void
}) {
  return <>
    <tr className={`owner-payroll-main-row${expanded ? ' is-expanded' : ''}`} onClick={onToggle}>
      <td><button type="button" className="owner-payroll-person" aria-expanded={expanded} onClick={(event) => { event.stopPropagation(); onToggle() }}><span>{record.instructor.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><strong>{record.instructor.name}<small>{record.instructor.area}</small></strong></button></td>
      <td>{record.teachingHours.toFixed(1)} hrs</td>
      <td>{record.rtoHours.toFixed(1)} hrs</td>
      <td>{record.waitingHours.toFixed(1)} hrs</td>
      <td>{currency.format(record.rate)}<small className="owner-payroll-rate-unit">/ hr · snapshot</small></td>
      <td><strong className="owner-payroll-total">{currency.format(total)}</strong>{hasPending && <small className="owner-payroll-pending-inline">Exception pending</small>}</td>
      <td><PayrollStatusBadge status={status} /></td>
      <td><button type="button" className="owner-payroll-expand" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${record.instructor.name} time entries`} onClick={(event) => { event.stopPropagation(); onToggle() }}>{expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button></td>
    </tr>
    {expanded && <tr className="owner-payroll-detail-row"><td colSpan={8}>
      <div className="owner-payroll-detail">
        <div className="owner-payroll-detail-heading"><div><h3>Time entries</h3><p>Reason and approver are shown for every payroll entry.</p></div><Can action="owner.payroll.approve"><button type="button" disabled={status !== 'Draft' || hasPending} onClick={onApprove}>{status === 'Approved' ? <><Check size={13} />Approved</> : status === 'Finalized' ? <><Check size={13} />Finalized</> : <><Check size={13} />Approve payroll</>}</button></Can></div>
        <div className="owner-payroll-entry-list">{record.entries.map((entry) => {
          const decision = reviewDecisions[`${period}:${entry.id}`]
          const reviewRequired = entry.category === 'Overtime exception'
          return <article className={`owner-payroll-entry${reviewRequired ? ' is-exception' : ''}`} key={entry.id}>
            <span className="owner-payroll-entry-date">{formatDate(entry.date)}</span>
            <div className="owner-payroll-entry-main"><strong>{entry.category}{reviewRequired && !decision && <em><AlertTriangle size={12} />Owner review needed</em>}</strong><span>{entry.reason}{decision?.reason ? ` · Rejection: ${decision.reason}` : ''}</span></div>
            <span className="owner-payroll-entry-hours">{entry.hours.toFixed(1)} hrs</span>
            <span className="owner-payroll-approver">{decision ? `${decision.decision} by owner` : entry.approver}</span>
            {reviewRequired && !decision && <Can action="owner.payroll.approve"><div className="owner-payroll-entry-actions"><button type="button" onClick={() => onReview(entry)}>Review</button></div></Can>}
            {reviewRequired && decision && <span className={`owner-payroll-decision owner-payroll-decision--${decision.decision.toLowerCase()}`}>{decision.decision}</span>}
          </article>
        })}</div>
      </div>
    </td></tr>}
  </>
}

function StaffTab({
  users,
  roleOverrides,
  auditLog,
  onChangeRole,
  onInvite,
}: {
  users: StaffUser[]
  roleOverrides: Record<string, StaffRole>
  auditLog: AuditEntry[]
  onChangeRole: (user: StaffUser, role: StaffRole) => void
  onInvite: () => void
}) {
  return <div className="owner-staff-layout">
    <section className="owner-payroll-table-card owner-staff-card">
      <header className="owner-payroll-card-heading"><div><h2>Staff &amp; roles</h2><p>Manage workspace roles; each role change is logged below.</p></div><button type="button" className="owner-invite-button" onClick={onInvite}><Plus size={15} />Invite user</button></header>
      <div className="owner-staff-table-scroll"><table className="owner-staff-table"><thead><tr><th>User</th><th>Role</th><th>Access</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}>
        <td><div className="owner-staff-user"><span>{user.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><strong>{user.name}<small>{user.email}</small></strong></div></td>
        <td><label className="owner-staff-role-select"><span className="sr-only">Role for {user.name}</span><select aria-label={`Role for ${user.name}`} value={roleOverrides[user.id] ?? user.role} onChange={(event) => onChangeRole(user, event.target.value as StaffRole)}>{roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}</select><ChevronDown size={13} /></label></td>
        <td><span className={`owner-staff-access owner-staff-access--${user.status === 'Active' ? 'active' : 'pending'}`}>{user.status === 'Active' ? <CircleCheck size={13} /> : <Clock3 size={13} />}{user.status}</span></td>
      </tr>)}</tbody></table></div>
    </section>
    <section className="owner-payroll-table-card owner-audit-card">
      <header className="owner-payroll-card-heading"><div><h2><History size={16} />Role-change audit log</h2><p>Recent access changes made in this demo session.</p></div><span>{auditLog.length} changes</span></header>
      {auditLog.length ? <ol className="owner-audit-list">{auditLog.map((entry) => <li key={entry.id}><span className="owner-audit-icon"><Users size={14} /></span><div><strong>{entry.name}</strong><p><span>{entry.from}</span><ChevronRight size={12} /><span>{entry.to}</span></p><small>{entry.email} · {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(entry.at)} · Changed by Owner</small></div></li>)}</ol>
        : <div className="owner-audit-empty"><History size={19} /><strong>No role changes yet</strong><span>Changes made from the role dropdown will appear here.</span></div>}
    </section>
  </div>
}
