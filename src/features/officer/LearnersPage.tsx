import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  CalendarDays,
  Check,
  CreditCard,
  GraduationCap,
  MonitorPlay,
  NotebookPen,
  Plus,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { StatusBadge, type StatusVariant } from '@/components/shared/StatusBadge'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { ConflictBanner } from '@/components/shared/ConflictBanner'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'
import { DocumentVaultPanel } from '@/features/officer/DocumentVaultPanel'
import { createLearnerDocuments, type VaultDocument } from '@/features/officer/documentVaultData'
import EnrolmentWizard from '@/features/officer/EnrolmentWizard'
import { useAudit } from '@/hooks/useAudit'
import { api } from '@/lib/api'
import { calculateLessonQuotaUsage } from '@/lib/lessonStatus'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import { useLessonStatusStore } from '@/stores/lessonStatusStore'
import { useAuditStore, type AuditRecord } from '@/stores/auditStore'
import { mockInstructors } from '@/mocks/data'
import type { LearnerStatus, MockLesson, MockPayment } from '@/mocks/types'

const learnerTabs = ['Overview', 'Lessons', 'Progress', 'Documents', 'Payments', 'RTO', 'Activity'] as const
type LearnerTab = typeof learnerTabs[number]
type ActionMode = 'book' | 'payment' | null

const statusLabels: Record<LearnerStatus, string> = {
  ENQUIRY: 'Enquiry',
  TRIAL: 'Trial',
  ENROLLED: 'Enrolled',
  COLD: 'Cold',
}

const statusVariants: Record<LearnerStatus, StatusVariant> = {
  ENQUIRY: 'enquiry',
  TRIAL: 'trial',
  ENROLLED: 'enrolled',
  COLD: 'cold',
}

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

function phoneFor(index: number) {
  const digits = String(9000010000 + index)
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`
}

function phoneDigitsFor(index: number) {
  return String(9000010000 + index)
}

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function prettyDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${date}T12:00:00`))
}

function quotaTotal(packageId: string) {
  if (packageId === 'two-wheeler') return 10
  if (packageId === 'refresher') return 1
  return 20
}

function learnerLicenceStatus(index: number, status: LearnerStatus, licenceDate: string | null) {
  if (licenceDate) return 'Have LL'
  if (status !== 'ENQUIRY' && index % 2 === 1) return 'Applied'
  return 'No LL'
}

export default function LearnersPage() {
  const audit = useAudit()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedLearnerId = searchParams.get('learner')
  const [search, setSearch] = useState('')
  const [statusOverrides, setStatusOverrides] = useState<Partial<Record<string, LearnerStatus>>>({})
  const [packageOverrides, setPackageOverrides] = useState<Record<string, string>>({})
  const [tabSelection, setTabSelection] = useState<{ learnerId: string | null; tab: LearnerTab }>({ learnerId: null, tab: 'Overview' })
  const [actionMode, setActionMode] = useState<ActionMode>(null)
  const [conversionWizardOpen, setConversionWizardOpen] = useState(false)
  const [vaultDocuments, setVaultDocuments] = useState<Record<string, VaultDocument[]>>({})
  const [bookedLessons, setBookedLessons] = useState<Record<string, { date: string; time: string }[]>>({})
  const [recordedPayments, setRecordedPayments] = useState<MockPayment[]>([])
  const [paymentCredits, setPaymentCredits] = useState<Record<string, number>>({})
  const [activityEntries, setActivityEntries] = useState<Record<string, string[]>>({})
  const [bookingDate, setBookingDate] = useState(localDate())
  const [bookingTime, setBookingTime] = useState('10:00')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<MockPayment['method']>('UPI')
  const [actionMessage, setActionMessage] = useState('')
  const [bookingConflict, setBookingConflict] = useState<{ title: string; description: string } | null>(null)

  const learnersQuery = useQuery({ queryKey: ['officer-learners'], queryFn: api.getLearners, staleTime: 30_000 })
  const packagesQuery = useQuery({ queryKey: ['officer-learner-packages'], queryFn: api.getPackages, staleTime: 30_000 })
  const lessonsQuery = useQuery({ queryKey: ['officer-learner-lessons'], queryFn: api.getCurrentWeekLessons, staleTime: 30_000 })
  const paymentsQuery = useQuery({ queryKey: ['officer-learner-payments'], queryFn: api.getPayments, staleTime: 30_000 })
  const lessonsWithStatus = useLessonsWithStatus(lessonsQuery.data)
  const lessonStatusEvents = useLessonStatusStore((state) => state.events)
  const auditEntries = useAuditStore((state) => state.entries)

  const records = useMemo(() => {
    if (!learnersQuery.data || !packagesQuery.data || !lessonsQuery.data || !paymentsQuery.data) return []

    return learnersQuery.data.map((learner, index) => {
      const status = statusOverrides[learner.id] ?? learner.status
      const packageId = packageOverrides[learner.id] ?? learner.packageId
      const course = packagesQuery.data.find((item) => item.id === packageId)
      const lessons = lessonsWithStatus.filter((lesson) => lesson.learnerId === learner.id)
      const payments = [...paymentsQuery.data, ...recordedPayments].filter((payment) => payment.learnerId === learner.id)
      const outstanding = payments
        .filter((payment) => payment.status === 'PENDING' || payment.status === 'OVERDUE')
        .reduce((sum, payment) => sum + payment.amount, 0)
      const quota = status === 'ENROLLED'
        ? Math.max(quotaTotal(packageId) - calculateLessonQuotaUsage(learner.id, lessonsWithStatus, lessonStatusEvents).used, 0)
        : null

      return {
        ...learner,
        packageId,
        index,
        status,
        courseName: course?.name ?? 'Course not assigned',
        phone: phoneFor(index),
        phoneDigits: phoneDigitsFor(index),
        licenceStatus: learnerLicenceStatus(index, status, learner.learnerLicenceDate),
        quota,
        outstanding: Math.max(outstanding - (paymentCredits[learner.id] ?? 0), 0),
        lessons,
        payments,
      }
    })
  }, [learnersQuery.data, lessonsQuery.data, lessonsWithStatus, lessonStatusEvents, packageOverrides, packagesQuery.data, paymentCredits, paymentsQuery.data, recordedPayments, statusOverrides])

  const filteredRecords = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return records
    const digits = term.replace(/\D/g, '')
    return records.filter((learner) =>
      learner.name.toLowerCase().includes(term)
      || (digits.length > 0 && learner.phoneDigits.includes(digits)),
    )
  }, [records, search])

  const selectedLearner = records.find((learner) => learner.id === requestedLearnerId) ?? null
  const learnerAuditEntries = useMemo(
    () => auditEntries
      .filter((entry) => entry.entityId === requestedLearnerId || Boolean(requestedLearnerId && entry.relatedEntityIds?.includes(requestedLearnerId)))
      .sort((left, right) => right.timestamp.localeCompare(left.timestamp)),
    [auditEntries, requestedLearnerId],
  )
  const activeTab = tabSelection.learnerId === requestedLearnerId ? tabSelection.tab : 'Overview'
  const learners = learnersQuery.data ?? []
  const dueTotal = records.reduce((sum, learner) => sum + learner.outstanding, 0)

  function closeDrawer() {
    if (requestedLearnerId) {
      const params = new URLSearchParams(searchParams)
      params.delete('learner')
      setSearchParams(params, { replace: true })
    }
  }

  function openLearner(learnerId: string) {
    const params = new URLSearchParams(searchParams)
    params.set('learner', learnerId)
    setSearchParams(params)
    setTabSelection({ learnerId, tab: 'Overview' })
    setActionMessage('')
  }

  function openAction(mode: Exclude<ActionMode, null>) {
    setActionMode(mode)
    setActionMessage('')
    setBookingConflict(null)
    if (mode === 'payment' && selectedLearner) {
      setPaymentAmount(selectedLearner.outstanding > 0 ? String(selectedLearner.outstanding) : '')
    }
  }

  function openConversionWizard() {
    setActionMessage('')
    setConversionWizardOpen(true)
  }

  function completeConversion(packageId: string, packageName: string) {
    if (!selectedLearner) return
    setStatusOverrides((current) => ({ ...current, [selectedLearner.id]: 'ENROLLED' }))
    setPackageOverrides((current) => ({ ...current, [selectedLearner.id]: packageId }))
    addActivity(selectedLearner.id, `Enrolled in ${packageName}; one-time document and e-signature link generated.`)
    setActionMessage(`${packageName} enrolment confirmed.`)
    setConversionWizardOpen(false)
  }

  function addActivity(learnerId: string, entry: string) {
    setActivityEntries((current) => ({
      ...current,
      [learnerId]: [entry, ...(current[learnerId] ?? [])],
    }))
  }

  function submitAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedLearner || !actionMode) return

    if (actionMode === 'book') {
      const alreadyBooked = (bookedLessons[selectedLearner.id] ?? []).some((lesson) =>
        lesson.date === bookingDate && lesson.time === bookingTime,
      ) || lessonsWithStatus.some((lesson) =>
        lesson.learnerId === selectedLearner.id
        && lesson.date === bookingDate
        && lesson.startTime === bookingTime
        && (lesson.status === 'BOOKED' || lesson.status === 'IN_PROGRESS'),
      )
      if (alreadyBooked) {
        setBookingConflict({
          title: '409 · Learner already has a lesson',
          description: 'This learner already has an active lesson at that time. Choose another slot before booking.',
        })
        return
      }
      const lessonId = `officer-booking-${Date.now()}`
      setBookedLessons((current) => ({
        ...current,
        [selectedLearner.id]: [...(current[selectedLearner.id] ?? []), { date: bookingDate, time: bookingTime }],
      }))
      audit({
        action: 'Lesson booked',
        entityType: 'lesson',
        entityId: lessonId,
        entityLabel: `${selectedLearner.name} · ${prettyDate(bookingDate)} ${bookingTime}`,
        relatedEntityIds: [selectedLearner.id],
        before: null,
        after: { date: bookingDate, startTime: bookingTime, status: 'BOOKED' },
        reason: 'Lesson booked by officer from learner profile.',
      })
      addActivity(selectedLearner.id, `Lesson booked for ${prettyDate(bookingDate)} at ${bookingTime}.`)
      setTabSelection({ learnerId: selectedLearner.id, tab: 'Lessons' })
      setActionMessage('Lesson added to the learner schedule.')
    } else {
      const amount = Number(paymentAmount)
      if (!Number.isFinite(amount) || amount <= 0) return
      const paymentId = `recorded-payment-${Date.now()}`
      const paymentDate = localDate()
      setRecordedPayments((current) => [...current, {
        id: paymentId,
        learnerId: selectedLearner.id,
        amount,
        method: paymentMethod,
        date: paymentDate,
        status: 'PAID',
      }])
      audit({
        action: 'Payment recorded',
        entityType: 'payment',
        entityId: paymentId,
        entityLabel: `${selectedLearner.name} · ${paymentId}`,
        relatedEntityIds: [selectedLearner.id],
        before: null,
        after: { amount, method: paymentMethod, status: 'PAID', date: paymentDate },
        reason: 'Payment recorded by officer from learner profile.',
      })
      setPaymentCredits((current) => ({
        ...current,
        [selectedLearner.id]: (current[selectedLearner.id] ?? 0) + amount,
      }))
      addActivity(selectedLearner.id, `Payment of ${currency.format(amount)} recorded via ${paymentMethod.replace('_', ' ')}.`)
      setTabSelection({ learnerId: selectedLearner.id, tab: 'Payments' })
      setActionMessage(`${currency.format(amount)} payment recorded.`)
    }
    setActionMode(null)
  }

  function handleRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, learnerId: string) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openLearner(learnerId)
    }
  }

  const isPending = learnersQuery.isPending || packagesQuery.isPending || lessonsQuery.isPending || paymentsQuery.isPending
  const queryError = learnersQuery.error ?? packagesQuery.error ?? lessonsQuery.error ?? paymentsQuery.error

  return (
    <div className="role-page learners-page">
      <header className="learners-page-heading">
        <div>
          <p className="role-eyebrow">Officer workspace · Pune demo</p>
          <h1>Learners</h1>
          <p>Find a learner and keep their learning journey on track.</p>
        </div>
        <div className="learners-heading-count"><GraduationCap aria-hidden="true" size={17} />{learners.length} learner records</div>
      </header>

      <section aria-label="Learner overview" className="learners-summary">
        <article><span>Total learners</span><strong>{learners.length}</strong><small>Across every pipeline stage</small></article>
        <article><span>Enrolled</span><strong>{records.filter((learner) => learner.status === 'ENROLLED').length}</strong><small>Active course records</small></article>
        <article><span>Outstanding dues</span><strong>{currency.format(dueTotal)}</strong><small>Pending and overdue</small></article>
      </section>

      <section aria-label="Learners directory" className="learners-directory">
        <header className="learners-directory-header">
          <div><h2>All learners</h2><p>{filteredRecords.length} of {records.length} records</p></div>
          <label className="learners-search">
            <Search aria-hidden="true" size={17} />
            <input aria-label="Search learners by name or phone" onChange={(event) => setSearch(event.target.value)} placeholder="Search name or phone" value={search} />
            {search && <button aria-label="Clear learner search" onClick={() => setSearch('')} type="button"><X size={15} /></button>}
          </label>
        </header>

        {isPending && <div className="learners-query-state" role="status"><span className="sr-only">Loading learner records</span><LoadingSkeleton lines={5} /></div>}
        {queryError && <ErrorState
          description={queryError instanceof Error ? queryError.message : 'The learner records could not be loaded.'}
          onRetry={() => { void Promise.all([learnersQuery.refetch(), packagesQuery.refetch(), lessonsQuery.refetch(), paymentsQuery.refetch()]) }}
          title="Could not load learner records"
        />}
        {!isPending && !queryError && (
          <div className="learners-table-scroll">
            <table className="learners-table">
              <thead><tr>
                <th scope="col">Learner</th><th scope="col">Phone</th><th scope="col">Course</th><th scope="col">Status</th>
                <th scope="col">Quota left</th><th scope="col">LL status</th><th scope="col">Dues</th>
              </tr></thead>
              <tbody>
                {filteredRecords.map((learner) => (
                  <tr
                    aria-label={`Open ${learner.name}`}
                    key={learner.id}
                    onClick={() => openLearner(learner.id)}
                    onKeyDown={(event) => handleRowKeyDown(event, learner.id)}
                    tabIndex={0}
                  >
                    <td><span className="learners-name-cell"><span className="learners-avatar" aria-hidden="true">{learner.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><span><strong>{learner.name}</strong><small>{learner.area}</small></span></span></td>
                    <td className="learners-phone-cell">{learner.phone}</td>
                    <td>{learner.courseName}</td>
                    <td><StatusBadge variant={statusVariants[learner.status]}>{statusLabels[learner.status]}</StatusBadge></td>
                    <td>{learner.quota === null ? <span className="learners-muted-cell">—</span> : <strong className="learners-quota">{learner.quota}<small> left</small></strong>}</td>
                    <td><span className={`learners-licence-state${learner.licenceStatus === 'Have LL' ? ' is-ready' : ''}`}><span />{learner.licenceStatus}</span></td>
                    <td className={learner.outstanding > 0 ? 'learners-dues-cell' : 'learners-muted-cell'}>{learner.outstanding > 0 ? currency.format(learner.outstanding) : '—'}</td>
                  </tr>
                ))}
                {!filteredRecords.length && <tr><td colSpan={7}><EmptyState description={search ? `No learners match “${search}”. Try another name or phone number.` : 'No learner records are available.'} title={search ? 'No matching learners' : 'No learners yet'} /></td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedLearner && (
        <div className="learner-drawer-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDrawer() }}>
          <aside aria-labelledby="learner-drawer-title" aria-modal="true" className="learner-drawer" role="dialog">
            <header className="learner-drawer-header">
              <div className="learner-drawer-identity">
                <span className="learners-avatar learners-avatar--large" aria-hidden="true">{selectedLearner.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
                <div>
                  <p className="role-eyebrow">Learner record</p>
                  <h2 id="learner-drawer-title">{selectedLearner.name}</h2>
                  <span className="learner-drawer-contact">{selectedLearner.phone} <span>·</span> {selectedLearner.area}</span>
                </div>
                <button aria-label="Close learner details" className="learners-icon-button" onClick={closeDrawer} type="button"><X size={19} /></button>
              </div>
              <div className="learner-quick-actions">
                <button onClick={() => openAction('book')} type="button"><CalendarDays aria-hidden="true" size={15} />Book lesson</button>
                <button onClick={() => openAction('payment')} type="button"><CreditCard aria-hidden="true" size={15} />Record payment</button>
                {selectedLearner.status !== 'ENROLLED' && <button className="learner-convert-action" onClick={openConversionWizard} type="button"><Check aria-hidden="true" size={15} />Convert to enrolled</button>}
              </div>
              {actionMessage && <p className="learner-action-message" role="status"><Check aria-hidden="true" size={14} />{actionMessage}</p>}
            </header>

            <nav aria-label="Learner details" className="learner-detail-tabs" role="tablist">
              {learnerTabs.map((tab) => (
                <button
                  aria-selected={activeTab === tab}
                  className={activeTab === tab ? 'is-active' : ''}
                  id={`learner-tab-${tab.toLowerCase().replace(/\s/g, '-')}`}
                  key={tab}
                  onClick={() => setTabSelection({ learnerId: selectedLearner.id, tab })}
                  role="tab"
                  type="button"
                >{tab}</button>
              ))}
            </nav>

            <div aria-labelledby={`learner-tab-${activeTab.toLowerCase().replace(/\s/g, '-')}`} className="learner-detail-content" role="tabpanel">
              {activeTab === 'Overview' && <OverviewPanel learner={selectedLearner} />}
              {activeTab === 'Lessons' && (
                <LessonsPanel
                  bookings={bookedLessons[selectedLearner.id] ?? []}
                  instructorNames={mockInstructors.map((instructor) => instructor.name)}
                  lessons={selectedLearner.lessons}
                />
              )}
              {activeTab === 'Progress' && <ProgressPanel learnerName={selectedLearner.name} />}
              {activeTab === 'Documents' && (
                <DocumentVaultPanel
                  documents={vaultDocuments[selectedLearner.id] ?? createLearnerDocuments(selectedLearner.index)}
                  learner={selectedLearner}
                  onChange={(documents) => setVaultDocuments((current) => ({ ...current, [selectedLearner.id]: documents }))}
                />
              )}
              {activeTab === 'Payments' && <PaymentsPanel learner={selectedLearner} />}
              {activeTab === 'RTO' && <RtoPanel learner={selectedLearner} />}
              {activeTab === 'Activity' && <ActivityPanel auditEntries={learnerAuditEntries} entries={activityEntries[selectedLearner.id] ?? []} learner={selectedLearner} />}
            </div>
          </aside>
        </div>
      )}

      {actionMode && selectedLearner && (
        <div className="learner-action-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setActionMode(null) }}>
          <section aria-labelledby="learner-action-title" aria-modal="true" className="learner-action-dialog" role="dialog">
            <header><span className="learner-action-dialog-icon">{actionMode === 'book' ? <CalendarDays size={18} /> : <CreditCard size={18} />}</span><button aria-label="Close action" className="learners-icon-button" onClick={() => setActionMode(null)} type="button"><X size={18} /></button></header>
            {bookingConflict && actionMode === 'book' && <ConflictBanner actionLabel="Dismiss" description={bookingConflict.description} onAction={() => setBookingConflict(null)} title={bookingConflict.title} />}
            <h2 id="learner-action-title">{actionMode === 'book' ? 'Book a lesson' : 'Record a payment'}</h2>
            <p>{selectedLearner.name} · {selectedLearner.courseName}</p>
            <form onSubmit={submitAction}>
              {actionMode === 'book' ? (
                <div className="learner-action-form-row">
                  <label>Date<input onChange={(event) => setBookingDate(event.target.value)} required type="date" value={bookingDate} /></label>
                  <label>Start time<input onChange={(event) => setBookingTime(event.target.value)} required type="time" value={bookingTime} /></label>
                </div>
              ) : (
                <>
                  <label>Amount<input min="1" onChange={(event) => setPaymentAmount(event.target.value)} required type="number" value={paymentAmount} /></label>
                  <label>Payment method<select onChange={(event) => setPaymentMethod(event.target.value as MockPayment['method'])} value={paymentMethod}><option value="UPI">UPI</option><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option></select></label>
                </>
              )}
              <div className="learner-action-dialog-footer">
                <button className="learners-secondary-button" onClick={() => setActionMode(null)} type="button">Cancel</button>
                <button className="learners-primary-button" type="submit"><Plus aria-hidden="true" size={15} />{actionMode === 'book' ? 'Book lesson' : 'Save payment'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {conversionWizardOpen && selectedLearner && (
        <EnrolmentWizard
          learner={selectedLearner}
          onCancel={() => setConversionWizardOpen(false)}
          onComplete={completeConversion}
        />
      )}
    </div>
  )
}

interface LearnerRecord {
  id: string
  name: string
  status: LearnerStatus
  courseName: string
  area: string
  createdAt: string
  learnerLicenceDate: string | null
  licenceStatus: string
  quota: number | null
  outstanding: number
  phone: string
  phoneDigits: string
  index: number
  packageId: string
  lessons: MockLesson[]
  payments: MockPayment[]
}

function DetailCard({ icon: Icon, label, value, meta }: { icon: LucideIcon; label: string; value: string; meta?: string }) {
  return <article className="learner-detail-card"><span className="learner-detail-card-icon"><Icon aria-hidden="true" size={16} /></span><div><span>{label}</span><strong>{value}</strong>{meta && <small>{meta}</small>}</div></article>
}

function OverviewPanel({ learner }: { learner: LearnerRecord }) {
  if (!learner) return null
  return (
    <div className="learner-panel">
      <div className="learner-detail-grid">
        <DetailCard icon={GraduationCap} label="Course" value={learner.courseName} meta={learner.status === 'ENROLLED' ? 'Enrolled learner' : 'Current pathway'} />
        <DetailCard icon={Activity} label="Status" value={statusLabels[learner.status]} meta={`Added ${prettyDate(learner.createdAt)}`} />
        <DetailCard icon={NotebookPen} label="Lessons remaining" value={learner.quota === null ? 'Not enrolled' : `${learner.quota} lessons`} meta={learner.quota === null ? 'Quota starts at enrolment' : 'Course quota left'} />
        {['car-learner', 'car-licence'].includes(learner.packageId) && <DetailCard icon={MonitorPlay} label="Simulator sessions" value="2/4" meta="Sessions completed" />}
        <DetailCard icon={CreditCard} label="Outstanding dues" value={learner.outstanding > 0 ? currency.format(learner.outstanding) : 'All clear'} meta={learner.outstanding > 0 ? 'Pending or overdue' : 'No pending balance'} />
      </div>
      <section className="learner-info-section">
        <h3>Learning details</h3>
        <dl><div><dt>Pick-up area</dt><dd>{learner.area}</dd></div><div><dt>Learner licence</dt><dd>{learner.licenceStatus}</dd></div><div><dt>LL date</dt><dd>{learner.learnerLicenceDate ? prettyDate(learner.learnerLicenceDate) : 'Not recorded'}</dd></div></dl>
      </section>
      <section className="learner-next-step"><span><CalendarDays aria-hidden="true" size={16} /></span><div><strong>Next step</strong><p>{learner.status === 'ENQUIRY' ? 'Follow up and confirm a trial lesson.' : learner.status === 'TRIAL' ? 'Check in after the trial and discuss enrolment.' : learner.status === 'COLD' ? 'Reconnect when the learner is ready.' : 'Keep lessons and learner licence milestones on schedule.'}</p></div></section>
    </div>
  )
}

function LessonsPanel({ lessons, bookings, instructorNames }: {
  lessons: LearnerRecord['lessons']
  bookings: { date: string; time: string }[]
  instructorNames: string[]
}) {
  const lessonRows = [
    ...bookings.map((booking, index) => ({ id: `booking-${index}`, date: booking.date, startTime: booking.time, status: 'BOOKED' as const, durationMinutes: 45 })),
    ...lessons,
  ].sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))
  return (
    <div className="learner-panel">
      <div className="learner-panel-heading"><div><h3>Lesson history</h3><p>Scheduled and completed driving sessions.</p></div><span>{lessonRows.length} sessions</span></div>
      {lessonRows.length ? <div className="learner-event-list">{lessonRows.map((lesson, index) => (
        <article className="learner-event-row" key={lesson.id}><span className={`learner-event-symbol learner-event-symbol--${lesson.status.toLowerCase()}`}><CalendarDays size={16} /></span><div><strong>{prettyDate(lesson.date)} · {lesson.startTime}</strong><p>{lesson.durationMinutes} min · Instructor {instructorNames[index % instructorNames.length]}</p></div><LessonStatusBadge status={lesson.status} /></article>
      ))}</div> : <div className="learner-empty-detail"><CalendarDays size={20} /><p>No lessons recorded yet.</p></div>}
    </div>
  )
}

function ProgressPanel({ learnerName }: { learnerName: string }) {
  return (
    <div className="learner-panel">
      <div className="learner-public-note-banner"><NotebookPen aria-hidden="true" size={17} /><div><strong>Public progress notes</strong><p>Only notes shared with the learner appear here.</p></div></div>
      <div className="learner-note-card"><div><span className="learner-note-avatar">{learnerName.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><div><strong>Practice note</strong><small>Shared with learner · 2 days ago</small></div></div><p>Good progress with low-speed control and smooth starts. Next session will practise turns and lane positioning.</p></div>
      <div className="learner-note-card"><div><span className="learner-note-avatar learner-note-avatar--blue">FG</span><div><strong>Milestone</strong><small>Shared with learner · 1 week ago</small></div></div><p>Completed the vehicle familiarisation and basic controls session.</p></div>
    </div>
  )
}

function PaymentsPanel({ learner }: { learner: LearnerRecord }) {
  const sortedPayments = [...learner.payments].sort((a, b) => b.date.localeCompare(a.date))
  return <div className="learner-panel"><div className="learner-panel-heading"><div><h3>Payments</h3><p>Receipts and balance history.</p></div><strong className={learner.outstanding ? 'learner-payment-due' : 'learner-payment-clear'}>{learner.outstanding ? `${currency.format(learner.outstanding)} due` : 'No dues'}</strong></div>{sortedPayments.length ? <div className="learner-event-list">{sortedPayments.map((payment) => <article className="learner-event-row" key={payment.id}><span className="learner-event-symbol"><CreditCard size={16} /></span><div><strong>{currency.format(payment.amount)}</strong><p>{prettyDate(payment.date)} · {payment.method.replace('_', ' ')}</p></div><StatusBadge variant={payment.status === 'PAID' ? 'paid' : payment.status === 'OVERDUE' ? 'overdue' : 'pending'}>{payment.status === 'PAID' ? 'Paid' : payment.status === 'OVERDUE' ? 'Overdue' : 'Pending'}</StatusBadge></article>)}</div> : <div className="learner-empty-detail"><CreditCard size={20} /><p>No payments recorded yet.</p></div>}</div>
}

function RtoPanel({ learner }: { learner: LearnerRecord }) {
  const steps = [
    { title: 'Learner licence', detail: learner.learnerLicenceDate ? `Recorded ${prettyDate(learner.learnerLicenceDate)}` : 'Licence application not recorded', done: Boolean(learner.learnerLicenceDate) },
    { title: 'Training lessons', detail: learner.status === 'ENROLLED' ? `${learner.quota ?? 0} lessons remaining` : 'Starts after enrolment', done: learner.status === 'ENROLLED' },
    { title: 'Driving test readiness', detail: learner.status === 'ENROLLED' ? 'Plan after lesson assessment' : 'Not started', done: false },
    { title: 'RTO test', detail: 'Booking not scheduled', done: false },
  ]
  return <div className="learner-panel"><div className="learner-panel-heading"><div><h3>RTO pathway</h3><p>Licence and test-readiness milestones.</p></div><span className="learner-rto-status">In progress</span></div><div className="learner-rto-steps">{steps.map((step, index) => <article key={step.title}><span className={`learner-rto-marker${step.done ? ' is-done' : ''}`}>{step.done ? <Check size={13} /> : index + 1}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div>{index < steps.length - 1 && <span className="learner-rto-connector" />}</article>)}</div></div>
}

function ActivityPanel({ learner, entries, auditEntries }: { learner: LearnerRecord; entries: string[]; auditEntries: AuditRecord[] }) {
  const loggedEvents = auditEntries.map((entry) => ({
    title: entry.action,
    detail: `${new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.timestamp))} · ${entry.actor}`,
    change: `Before: ${JSON.stringify(entry.before ?? null)} · After: ${JSON.stringify(entry.after ?? null)}${entry.reason ? ` · ${entry.reason}` : ''}`,
    icon: Activity,
  }))
  const events = [
    ...loggedEvents,
    ...entries.map((title) => ({ title, detail: 'Just now · This session', icon: Activity })),
    { title: 'Learner record created', detail: `Added to the FirstGear register · ${prettyDate(learner.createdAt)}`, icon: Plus },
    ...(learner.status === 'ENROLLED' ? [{ title: 'Enrolment active', detail: 'Course status updated to enrolled · Current record', icon: GraduationCap }] : []),
    ...(learner.lessons.length ? [{ title: 'Lesson activity', detail: `${learner.lessons.length} lesson(s) in the current week schedule`, icon: CalendarDays }] : []),
    ...(learner.payments.length ? [{ title: 'Payment activity', detail: `${learner.payments.length} payment record(s) on file`, icon: CreditCard }] : []),
  ]
  return <div className="learner-panel"><div className="learner-panel-heading"><div><h3>Activity</h3><p>Audit events and recent events recorded on this learner profile.</p></div><Activity size={17} /></div><div className="learner-activity-list">{events.map((event, index) => { const Icon = event.icon; return <article key={`${event.title}-${index}`}><span><Icon size={15} /></span><div><strong>{event.title}</strong><p>{event.detail}</p>{'change' in event && typeof event.change === 'string' && <p>{event.change}</p>}</div></article> })}</div></div>
}
