import { useState, type FormEvent, type KeyboardEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Activity,
  CalendarDays,
  Check,
  CreditCard,
  GraduationCap,
  MonitorPlay,
  NotebookPen,
  KeyRound,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatusBadge, type StatusVariant } from '@/components/shared/StatusBadge'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { BookLessonForm } from '@/features/officer/BookLessonForm'
import { RecordPaymentForm } from '@/features/officer/RecordPaymentForm'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'
import { DocumentVaultPanel } from '@/features/officer/DocumentVaultPanel'
import EnrolmentWizard from '@/features/officer/EnrolmentWizard'
import { api } from '@/lib/api'
import { prettyDate, prettyDateTime } from '@/lib/time'
import type { LearnerRecord, LearnerStatus, RtoStage } from '@/types/domain'
import { Modal, ModalTitle } from '@/components/shared/Modal'
import '@/styles/officer-screens.css'

const learnerTabs = ['Overview', 'Lessons', 'Progress', 'Documents', 'Payments', 'RTO'] as const
type LearnerTab = typeof learnerTabs[number]
type ActionMode = 'book' | 'payment' | null

const statusLabels: Record<LearnerStatus, string> = {
  ENQUIRY: 'Enquiry',
  TRIAL: 'Trial',
  ENROLLED: 'Enrolled',
  COLD_CLOSED: 'Cold',
}

const statusVariants: Record<LearnerStatus, StatusVariant> = {
  ENQUIRY: 'enquiry',
  TRIAL: 'trial',
  ENROLLED: 'enrolled',
  COLD_CLOSED: 'cold',
}

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const courseName = (learner: LearnerRecord) => learner.course?.name ?? 'No course yet'
const due = (learner: LearnerRecord) => Number(learner.billing?.due ?? 0)
const licenceStatus = (learner: LearnerRecord) => learner.hasLicence === null ? 'Not recorded' : learner.hasLicence ? 'Have LL' : 'No LL'

export default function LearnersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedLearnerId = searchParams.get('learner')
  const [search, setSearch] = useState('')
  const [tabSelection, setTabSelection] = useState<{ learnerId: string | null; tab: LearnerTab }>({ learnerId: null, tab: 'Overview' })
  const [actionMode, setActionMode] = useState<ActionMode>(null)
  const [conversionWizardOpen, setConversionWizardOpen] = useState(false)
  const [actionMessage, setActionMessage] = useState('')
  const recordsQuery = useQuery({ queryKey: ['learner-records'], queryFn: api.getLearnerRecords })
  const createLogin = useMutation({ mutationFn: api.createLogin, onSuccess: () => setActionMessage('Login created. The learner signs in with their phone number.') })
  const [confirmLogin, setConfirmLogin] = useState(false)
  const records = recordsQuery.data ?? []

  const term = search.trim().toLowerCase()
  const digits = term.replace(/\D/g, '')
  const filteredRecords = records.filter((learner) =>
    learner.name.toLowerCase().includes(term) || (digits.length > 0 && learner.phone.includes(digits)))

  const selectedLearner = records.find((learner) => learner.id === requestedLearnerId) ?? null
  const activeTab = tabSelection.learnerId === requestedLearnerId ? tabSelection.tab : 'Overview'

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
    createLogin.reset()
  }

  function openAction(mode: Exclude<ActionMode, null>) {
    setActionMode(mode)
    setActionMessage('')
  }

  function finishAction(tab: LearnerTab, message: string) {
    if (selectedLearner) setTabSelection({ learnerId: selectedLearner.id, tab })
    setActionMessage(message)
    setActionMode(null)
    setConversionWizardOpen(false)
  }

  function handleRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, learnerId: string) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openLearner(learnerId)
    }
  }

  const { isPending, error: queryError } = recordsQuery

  return (
    <div className="role-page learners-page">
      <PageHeader
        actions={<span className="learners-heading-count">{records.length} learner records</span>}
        description="Search learner records by name or phone."
        title="Learners"
      />

      <div className="learners-filter-bar">
        <label className="learners-search">
          <Search aria-hidden="true" size={17} />
          <input aria-label="Search learners by name or phone" onChange={(event) => setSearch(event.target.value)} placeholder="Search name or phone" value={search} />
          {search && <button aria-label="Clear learner search" onClick={() => setSearch('')} type="button"><X size={15} /></button>}
        </label>
      </div>

      <section aria-label="Learners directory" className="learners-directory">
        <header className="learners-directory-header">
          <div><h2>All learners</h2><p>{filteredRecords.length} of {records.length} records</p></div>
        </header>

        {isPending && <div className="learners-query-state" role="status"><span className="sr-only">Loading learner records</span><LoadingSkeleton lines={5} /></div>}
        {queryError && <ErrorState
          description={queryError instanceof Error ? queryError.message : 'The learner records could not be loaded.'}
          onRetry={() => { void recordsQuery.refetch() }}
          title="Could not load learner records"
        />}
        {!isPending && !queryError && (
          <div className="learners-table-scroll">
            <table className="learners-table">
              <thead><tr>
                <th scope="col">Learner</th><th scope="col">Phone</th><th scope="col">Course</th><th scope="col">Status</th>
                <th scope="col">Lessons left</th><th scope="col">LL state</th><th scope="col">Dues</th>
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
                    <td><strong>{learner.name}</strong></td>
                    <td className="learners-phone-cell">{learner.phone}</td>
                    <td>{courseName(learner)}</td>
                    <td><StatusBadge variant={statusVariants[learner.status]}>{statusLabels[learner.status]}</StatusBadge></td>
                    <td>{!learner.quota ? <span className="learners-muted-cell">—</span> : <strong className="learners-quota">{learner.quota.remaining_lessons}<small> left</small></strong>}</td>
                    <td><span className={`learners-licence-state${learner.hasLicence ? ' is-ready' : ''}`}><span />{licenceStatus(learner)}</span></td>
                    <td className={due(learner) > 0 ? 'learners-dues-cell' : 'learners-muted-cell'}>{due(learner) > 0 ? currency.format(due(learner)) : '—'}</td>
                  </tr>
                ))}
                {!filteredRecords.length && <tr><td colSpan={7}><EmptyState description={search ? `No learners match “${search}”. Try another name or phone number.` : 'No learner records are available.'} title={search ? 'No matching learners' : 'No learners yet'} /></td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedLearner && (
        <Modal className="learner-drawer" onClose={closeDrawer} overlayClassName="learner-drawer-overlay">
          <header className="learner-drawer-header">
            <div className="learner-drawer-identity">
              <span className="learners-avatar learners-avatar--large" aria-hidden="true">{selectedLearner.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
              <div>
                <ModalTitle>{selectedLearner.name}</ModalTitle>
                <span className="learner-drawer-contact">{selectedLearner.phone} <span>·</span> {selectedLearner.area}</span>
              </div>
              <button aria-label="Close learner details" className="learners-icon-button" onClick={closeDrawer} type="button"><X size={19} /></button>
            </div>
            <div className="learner-quick-actions">
              <button onClick={() => openAction('book')} type="button"><CalendarDays aria-hidden="true" size={15} />Book lesson</button>
              <button onClick={() => openAction('payment')} type="button"><CreditCard aria-hidden="true" size={15} />Record payment</button>
              {selectedLearner.status !== 'ENROLLED' && <button className="learner-convert-action" onClick={() => { setActionMessage(''); setConversionWizardOpen(true) }} type="button"><Check aria-hidden="true" size={15} />Convert to enrolled</button>}
              {!selectedLearner.hasLogin && <button disabled={createLogin.isPending} onClick={() => selectedLearner.email ? setConfirmLogin(true) : createLogin.mutate(selectedLearner.id)} type="button"><KeyRound aria-hidden="true" size={15} />Create login</button>}
            </div>
            {/* The email may come from the public form, where anyone can enter someone else's number. */}
            <ConfirmDialog
              confirmLabel="Create login"
              description={`Login codes will go to ${selectedLearner.email}. Check with ${selectedLearner.name} that this email is theirs.`}
              onConfirm={() => createLogin.mutate(selectedLearner.id)}
              onOpenChange={setConfirmLogin}
              open={confirmLogin}
              title="Is this email right?"
            />
            {createLogin.error && <p className="learner-action-message" role="alert">{createLogin.error.message}</p>}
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
            {activeTab === 'Overview' && <OverviewPanel key={selectedLearner.id} learner={selectedLearner} />}
            {activeTab === 'Lessons' && <LessonsPanel learnerId={selectedLearner.id} />}
            {activeTab === 'Progress' && <ProgressPanel learnerId={selectedLearner.id} />}
            {activeTab === 'Documents' && <DocumentVaultPanel key={selectedLearner.id} learner={selectedLearner} />}
            {activeTab === 'Payments' && <PaymentsPanel learner={selectedLearner} />}
            {activeTab === 'RTO' && <RtoPanel learner={selectedLearner} />}
          </div>
        </Modal>
      )}

      {actionMode && selectedLearner && (
        <Modal className="learner-action-dialog" onClose={() => setActionMode(null)} overlayClassName="learner-action-overlay">
          <header><span className="learner-action-dialog-icon">{actionMode === 'book' ? <CalendarDays size={18} /> : <CreditCard size={18} />}</span><button aria-label="Close action" className="learners-icon-button" onClick={() => setActionMode(null)} type="button"><X size={18} /></button></header>
          <ModalTitle>{actionMode === 'book' ? 'Book a lesson' : 'Record a payment'}</ModalTitle>
          <p>{selectedLearner.name} · {courseName(selectedLearner)}</p>
          {actionMode === 'book'
            ? <BookLessonForm learner={selectedLearner} onBooked={(message) => finishAction('Lessons', message)} onCancel={() => setActionMode(null)} />
            : <RecordPaymentForm learner={selectedLearner} onCancel={() => setActionMode(null)} onSaved={(message) => finishAction('Payments', message)} />}
        </Modal>
      )}
      {conversionWizardOpen && selectedLearner && (
        <EnrolmentWizard
          learner={selectedLearner}
          onCancel={() => setConversionWizardOpen(false)}
          onComplete={(packageName) => finishAction('Overview', `${packageName} enrolment confirmed.`)}
        />
      )}
    </div>
  )
}

function DetailCard({ icon: Icon, label, value, meta }: { icon: LucideIcon; label: string; value: string; meta?: string }) {
  return <article className="learner-detail-card"><span className="learner-detail-card-icon"><Icon aria-hidden="true" size={16} /></span><div><span>{label}</span><strong>{value}</strong>{meta && <small>{meta}</small>}</div></article>
}

function OverviewPanel({ learner }: { learner: LearnerRecord }) {
  const saveEmail = useMutation({ mutationFn: (email: string | null) => api.updateLearner(learner.id, { email }) })
  function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    saveEmail.mutate(String(new FormData(event.currentTarget).get('email')).trim() || null)
  }
  return (
    <div className="learner-panel">
      <div className="learner-detail-grid">
        <DetailCard icon={GraduationCap} label="Course" value={courseName(learner)} meta={learner.status === 'ENROLLED' ? 'Enrolled learner' : 'Current pathway'} />
        <DetailCard icon={Activity} label="Status" value={statusLabels[learner.status]} meta={`Added ${prettyDate(learner.createdAt)}`} />
        <DetailCard icon={NotebookPen} label="Lessons remaining" value={learner.quota ? `${learner.quota.remaining_lessons} lessons` : 'Not enrolled'} meta={learner.quota ? 'Course quota left' : 'Quota starts at enrolment'} />
        {Boolean(learner.quota?.simulator_required) && <DetailCard icon={MonitorPlay} label="Simulator sessions" value={`${learner.quota?.simulator_completed}/${learner.quota?.simulator_required}`} meta="Sessions completed" />}
        <DetailCard icon={CreditCard} label="Outstanding dues" value={due(learner) > 0 ? currency.format(due(learner)) : 'All clear'} meta={due(learner) > 0 ? 'Left to pay' : 'No pending balance'} />
      </div>
      <section className="learner-info-section">
        <h3>Learning details</h3>
        <dl><div><dt>Pick-up area</dt><dd>{learner.area}</dd></div><div><dt>Learner licence</dt><dd>{licenceStatus(learner)}</dd></div><div><dt>Woman instructor</dt><dd>{learner.wantsWomanInstructor ? 'Requested' : 'No preference'}</dd></div></dl>
        <form className="learner-email-form" onSubmit={submitEmail}>
          <label>Email<input defaultValue={learner.email ?? ''} maxLength={320} name="email" placeholder="Not recorded" type="email" /></label>
          <button className="learners-secondary-button" disabled={saveEmail.isPending} type="submit">Save email</button>
        </form>
        {saveEmail.error && <p className="learner-action-message" role="alert">{saveEmail.error.message}</p>}
        {saveEmail.isSuccess && <p className="learner-action-message" role="status"><Check aria-hidden="true" size={14} />Email saved.</p>}
      </section>
      <section className="learner-next-step"><span><CalendarDays aria-hidden="true" size={16} /></span><div><strong>Next step</strong><p>{learner.status === 'ENQUIRY' ? 'Follow up and confirm a trial lesson.' : learner.status === 'TRIAL' ? 'Check in after the trial and discuss enrolment.' : learner.status === 'COLD_CLOSED' ? 'Reconnect when the learner is ready.' : 'Keep lessons and learner licence milestones on schedule.'}</p></div></section>
    </div>
  )
}

function EmptyPanel({ error, isPending, text }: { error: Error | null; isPending: boolean; text: string }) {
  if (isPending) return <LoadingSkeleton lines={3} />
  return <div className="learner-empty-detail" role={error ? 'alert' : undefined}><CalendarDays size={20} /><p>{error?.message ?? text}</p></div>
}

function LessonsPanel({ learnerId }: { learnerId: string }) {
  const { data, error, isPending } = useQuery({ queryKey: ['training-history', learnerId], queryFn: () => api.getHistory(learnerId) })
  return (
    <div className="learner-panel">
      <div className="learner-panel-heading"><div><h3>Lessons</h3><p>Every driving lesson, newest first.</p></div><span>{data?.length ?? 0} sessions</span></div>
      {data?.length ? <div className="learner-event-list">{data.map((lesson) => (
        <article className="learner-event-row" key={lesson.lesson_id}><span className={`learner-event-symbol learner-event-symbol--${lesson.status.toLowerCase()}`}><CalendarDays size={16} /></span><div><strong>{prettyDateTime(lesson.start_at)}</strong><p>{Math.round((Date.parse(lesson.end_at) - Date.parse(lesson.start_at)) / 60_000)} min</p></div><LessonStatusBadge status={lesson.status} /></article>
      ))}</div> : <EmptyPanel error={error} isPending={isPending} text="No lessons recorded yet." />}
    </div>
  )
}

function ProgressPanel({ learnerId }: { learnerId: string }) {
  const { data, error, isPending } = useQuery({ queryKey: ['scorecards', learnerId], queryFn: () => api.getScorecards(learnerId) })
  return (
    <div className="learner-panel">
      <div className="learner-public-note-banner"><NotebookPen aria-hidden="true" size={17} /><div><strong>Lesson scorecards</strong><p>The learner sees the ratings and the public note, not the internal note.</p></div></div>
      {data?.length ? data.map((card) => (
        <div className="learner-note-card" key={card.lesson_id}>
          <div><div><strong>{prettyDateTime(card.start_at)}</strong><small>{Object.entries(card.skill_ratings).map(([skill, rating]) => `${skill} ${rating}/5`).join(' · ')}</small></div></div>
          <p>{card.public_note ?? 'No public note.'}</p>
          {card.internal_note && <p><strong>Internal:</strong> {card.internal_note}</p>}
        </div>
      )) : <EmptyPanel error={error} isPending={isPending} text="No scorecards yet. The instructor fills one in after a lesson." />}
    </div>
  )
}

function PaymentsPanel({ learner }: { learner: LearnerRecord }) {
  const payments = learner.billing?.payments ?? []
  return <div className="learner-panel"><div className="learner-panel-heading"><div><h3>Payments</h3><p>Receipts and balance history.</p></div><strong className={due(learner) > 0 ? 'learner-payment-due' : 'learner-payment-clear'}>{due(learner) > 0 ? `${currency.format(due(learner))} due` : 'No dues'}</strong></div>{payments.length ? <div className="learner-event-list">{payments.map((payment) => <article className="learner-event-row" key={payment.id}><span className="learner-event-symbol"><CreditCard size={16} /></span><div><strong>{currency.format(Number(payment.amount))}</strong><p>{prettyDate(payment.paid_at)} · {payment.method}{payment.adjustments.map((item) => ` · ${currency.format(Number(item.amount))} (${item.reason})`)}</p></div><StatusBadge variant="paid">Paid</StatusBadge></article>)}</div> : <div className="learner-empty-detail"><CreditCard size={20} /><p>No payments recorded yet.</p></div>}</div>
}

const rtoStatusLabels: Record<RtoStage, string> = {
  DOCUMENTS_PENDING: 'Documents pending', WAITING: '30-day wait', ELIGIBLE: 'Ready to book', TEST_BOOKED: 'Test booked', PASSED: 'Passed', FAILED: 'Failed, book again', EXPIRED: 'Licence expired',
}

function RtoPanel({ learner }: { learner: LearnerRecord }) {
  const { data, error, isPending } = useQuery({ queryKey: ['rto-cases', learner.id], queryFn: () => api.getRtoCases(learner.id) })
  const rtoCase = data?.find((item) => item.enrollment_id === learner.enrollment?.id) ?? data?.[0]
  if (!rtoCase) return <div className="learner-panel"><EmptyPanel error={error} isPending={isPending} text="No RTO case yet. Open one from the RTO page." /></div>
  const steps = [
    { title: 'Learner licence', detail: rtoCase.ll_issue_date ? `Issued ${prettyDate(rtoCase.ll_issue_date)}` : 'Issue date not recorded', done: Boolean(rtoCase.ll_issue_date) },
    { title: '30-day wait', detail: rtoCase.ll_eligibility_date ? `Can take the test from ${prettyDate(rtoCase.ll_eligibility_date)}` : 'Starts when the licence is issued', done: Boolean(rtoCase.licence && rtoCase.licence !== 'waiting') },
    { title: 'Practice car', detail: rtoCase.assigned_practice_vehicle_id ? 'Assigned' : 'Not assigned', done: Boolean(rtoCase.assigned_practice_vehicle_id) },
    { title: 'RTO test', detail: rtoStatusLabels[rtoCase.status], done: rtoCase.status === 'PASSED' },
  ]
  return <div className="learner-panel"><div className="learner-panel-heading"><div><h3>RTO pathway</h3><p>Licence and test milestones.</p></div><span className="learner-rto-status">{rtoStatusLabels[rtoCase.status]}</span></div><div className="learner-rto-steps">{steps.map((step, index) => <article key={step.title}><span className={`learner-rto-marker${step.done ? ' is-done' : ''}`}>{step.done ? <Check size={13} /> : index + 1}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div>{index < steps.length - 1 && <span className="learner-rto-connector" />}</article>)}</div></div>
}
