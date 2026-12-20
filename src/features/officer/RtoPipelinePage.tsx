import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CircleCheck,
  List,
  Plus,
  Route,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { Can } from '@/components/shared/Can'
import { PageHeader } from '@/components/shared/PageHeader'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { addDays, prettyDate, prettyDateTime, schoolDate, toInstant } from '@/lib/time'
import type { Booking, Instructor, LearnerRecord, RtoCase, RtoStage, Vehicle } from '@/types/domain'
import '@/styles/officer-rto.css'
import '@/styles/officer-screens.css'

type RtoRecord = { learner: LearnerRecord; case: RtoCase; car?: Vehicle; booking?: Booking; instructor?: Instructor }

const stageLabels: Record<RtoStage, string> = {
  DOCUMENTS_PENDING: 'Documents pending',
  WAITING: 'Waiting',
  ELIGIBLE: 'Eligible',
  TEST_BOOKED: 'Test booked',
  PASSED: 'Passed',
  FAILED: 'Failed',
  EXPIRED: 'LL expired',
}
const stages = Object.keys(stageLabels) as RtoStage[]
const licenceLabels = { waiting: 'Waiting', eligible: 'Eligible', expiring_soon: 'Expiring soon', expired: 'Expired' }
const licenceOf = (item: RtoCase) => item.licence ? licenceLabels[item.licence] : 'No LL dates'
const chipOf = (item: RtoCase) => (item.licence ?? 'waiting').replace('_', '-')
const dateOf = (value: string | null) => value ? prettyDate(value) : 'Not recorded'

/** Empty when a test can be booked now. The server has the final say. */
function bookingBlocker({ case: item }: RtoRecord) {
  if (item.status === 'TEST_BOOKED') return 'A test is already booked.'
  if (item.status === 'PASSED') return 'This learner has already passed the RTO test.'
  if (!item.ll_issue_date) return 'Record the learner licence dates first.'
  if (item.licence === 'waiting') return `Locked until ${dateOf(item.ll_eligibility_date)}: 30 days after the licence issue date.`
  if (item.licence === 'expired') return `Learner licence expired on ${dateOf(item.ll_expiry_date)}.`
  if (!item.assigned_practice_vehicle_id) return 'Choose the practice car first.'
  return ''
}

// shortcut: one request per enrolled learner, add a "list all cases" endpoint when there are hundreds
async function loadPipeline() {
  const today = schoolDate()
  const [learners, vehicles, instructors, bookings] = await Promise.all([
    api.getLearnerRecords(), api.getVehicles(), api.getInstructors(), api.getBookings(addDays(today, -3), addDays(today, 27)),
  ])
  const enrolled = learners.filter((learner) => learner.enrollment)
  const records = (await Promise.all(enrolled.map(async (learner) => (await api.getRtoCases(learner.id)).map((item): RtoRecord => {
    const booking = bookings.find((entry) => entry.id === item.rto_duty_reservation_id)
    return {
      learner, case: item, booking,
      car: vehicles.find((vehicle) => vehicle.id === item.assigned_practice_vehicle_id),
      instructor: instructors.find((entry) => entry.id === booking?.instructorId),
    }
  })))).flat()
  const withoutCase = enrolled.filter((learner) =>
    learner.enrollment?.status === 'ACTIVE' && !records.some((record) => record.case.enrollment_id === learner.enrollment?.id))
  return { records, withoutCase, instructors, cars: vehicles.filter((vehicle) => vehicle.type === 'CAR'), vehicles }
}

function RtoPipelinePage() {
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['officer-rto-pipeline'], queryFn: loadPipeline })
  const [boardMode, setBoardMode] = useState<'board' | 'table'>('table')
  const [dialog, setDialog] = useState<{ kind: 'setup' | 'book' | 'result'; caseId: string } | null>(null)
  const [newLearnerId, setNewLearnerId] = useState('')
  const [notice, setNotice] = useState('')
  const save = useMutation({
    mutationFn: ({ send }: { send: () => Promise<unknown>; message: string }) => send(),
    onSuccess: (_, { message }) => { setNotice(message); setDialog(null); setNewLearnerId('') },
  })

  if (!data) return <PageQueryState
    className="officer-rto-page"
    error={error}
    errorTitle="Could not load the RTO pipeline"
    isPending={isPending}
    loadingLabel="Loading learner licence pipeline"
    onRetry={() => { void refetch() }}
  />

  const { records, withoutCase } = data
  const expiringCount = records.filter(({ case: item }) => item.licence === 'expiring_soon').length
  const active = records.find((record) => record.case.id === dialog?.caseId)
  const newLearner = withoutCase.find((learner) => learner.id === newLearnerId)

  function open(kind: 'setup' | 'book' | 'result', record: RtoRecord) {
    save.reset()
    setDialog({ kind, caseId: record.case.id })
  }
  const dialogProps = { error: save.error, isPending: save.isPending, onClose: () => setDialog(null) }

  return (
    <main className="officer-rto-page">
      <PageHeader
        description="Track learner licence windows, test readiness, and outcomes."
        eyebrow="Officer workspace"
        title="RTO"
      />
      <div className="rto-filter-bar">
        <span>{records.length} learner licence records</span>
        <div className="rto-view-toggle" role="group" aria-label="Pipeline display">
          <button type="button" className={boardMode === 'board' ? 'is-active' : ''} aria-pressed={boardMode === 'board'} onClick={() => setBoardMode('board')}><Route size={15} /> Board</button>
          <button type="button" className={boardMode === 'table' ? 'is-active' : ''} aria-pressed={boardMode === 'table'} onClick={() => setBoardMode('table')}><List size={15} /> Table</button>
        </div>
      </div>

      <section className="rto-alert-strip" aria-label="Learner licence expiry alerts">
        <span className="rto-alert-icon"><AlertTriangle size={17} /></span>
        <div><strong>{expiringCount} LLs expiring soon</strong><p>Review upcoming learner-licence deadlines and book eligible tests in time.</p></div>
      </section>

      {withoutCase.length > 0 && <Can action="rto.date.edit">
        <form className="rto-form-grid" onSubmit={(event) => {
          event.preventDefault()
          const enrollmentId = newLearner?.enrollment?.id
          if (newLearner && enrollmentId) save.mutate({ message: `RTO case opened for ${newLearner.name}.`, send: () => api.createRtoCase(newLearner.id, enrollmentId) })
        }}>
          <label className="rto-form-field">Learner without an RTO case
            <select required value={newLearnerId} onChange={(event) => setNewLearnerId(event.target.value)}>
              <option value="">Choose a learner</option>
              {withoutCase.map((learner) => <option key={learner.id} value={learner.id}>{learner.name} · {learner.course?.name ?? 'Course'}</option>)}
            </select>
          </label>
          <footer className="rto-dialog-actions"><button type="submit" className="rto-primary-button" disabled={!newLearner || save.isPending}><Plus size={15} /> Open RTO case</button></footer>
        </form>
      </Can>}
      {save.error && !dialog && <p className="rto-form-error" role="alert">{save.error.message}</p>}

      {notice && (
        <div className="rto-success-notice" role="status">
          <CircleCheck size={17} /><span>{notice}</span>
          <button type="button" aria-label="Dismiss update" onClick={() => setNotice('')}><X size={15} /></button>
        </div>
      )}

      {boardMode === 'board' ? (
        <div className="rto-board" aria-label="RTO board">
          {stages.map((stage, index) => {
            const stageRecords = records.filter((record) => record.case.status === stage)
            return (
              <section className={`rto-lane rto-lane--${stage.toLowerCase()}`} key={stage} aria-labelledby={`rto-lane-${stage}`}>
                <header className="rto-lane-header">
                  <span className="rto-lane-step">{String(index + 1).padStart(2, '0')}</span>
                  <h2 id={`rto-lane-${stage}`}>{stageLabels[stage]}</h2>
                  <span className="rto-lane-count">{stageRecords.length}</span>
                </header>
                <div className="rto-lane-cards">
                  {stageRecords.map((record) => <RtoLearnerCard key={record.case.id} onOpen={(kind) => open(kind, record)} record={record} />)}
                  {!stageRecords.length && <div className="rto-lane-empty">No learners here</div>}
                </div>
              </section>
            )
          })}
        </div>
      ) : <RtoTable onOpen={open} records={records} />}

      {active && dialog?.kind === 'setup' && (
        <SetupDialog {...dialogProps} cars={data.cars} record={active} onSave={(issueDate, expiryDate, carId) => save.mutate({
          message: `Licence and car saved for ${active.learner.name}.`,
          send: async () => {
            const item = active.case
            if (issueDate !== item.ll_issue_date || (expiryDate && expiryDate !== item.ll_expiry_date)) await api.setLicence(active.learner.id, item.id, issueDate, expiryDate || null)
            if (carId && carId !== item.assigned_practice_vehicle_id) await api.setPracticeCar(active.learner.id, item.id, carId)
          },
        })} />
      )}
      {active && dialog?.kind === 'book' && (
        <TestBookingDialog {...dialogProps} instructors={data.instructors} record={active} onSave={(instructorId, startAt, minutes) => save.mutate({
          message: `RTO test booked for ${active.learner.name} on ${prettyDateTime(startAt)}.`,
          send: () => api.bookRtoDuty(active.learner.id, { enrollment_id: active.case.enrollment_id, instructor_id: instructorId, start_at: startAt, duration_min: minutes }),
        })} />
      )}
      {active && dialog?.kind === 'result' && (
        <PostTestDialog {...dialogProps} record={active} onSave={(passed) => save.mutate({
          message: passed ? `${active.learner.name} passed the RTO test.` : `${active.learner.name} did not pass. A new test can be booked.`,
          send: () => api.setRtoResult(active.learner.id, active.case.id, passed),
        })} />
      )}
    </main>
  )
}

const bookingText = ({ case: item, booking, car, instructor }: RtoRecord) => {
  if (item.status !== 'TEST_BOOKED') return ''
  // The timetable is read 27 days ahead, so a later test has no details here.
  return booking ? `${prettyDateTime(booking.startAt)} · ${car?.name ?? ''} · ${instructor?.name ?? ''}` : 'Booked, see the calendar for the time'
}

const inputLabels: Record<string, string> = { mock_tests: 'Mock tests', simulator: 'Simulator', attendance: 'Attendance', skills: 'Skills' }

function ReadinessScore({ enrollmentId }: { enrollmentId: string }) {
  const { data, error, isPending, mutate } = useMutation({ mutationFn: () => api.scoreReadiness(enrollmentId) })
  return <>
    <button type="button" className="rto-result-button" disabled={isPending} onClick={() => mutate()}>{data ? 'Update readiness' : 'Readiness score'}</button>
    {error && <span className="rto-disabled-reason" role="alert">{error.message}</span>}
    {data && <span className="rto-disabled-reason" role="status">
      <strong>{data.score === null ? 'No score yet' : `Readiness ${Number(data.score)} / 100`}</strong>
      {data.score === null
        ? ` · missing: ${data.missing_inputs.map((name) => inputLabels[name] ?? name).join(', ')}`
        : ` · ${Object.entries(data.inputs).map(([name, input]) => `${inputLabels[name] ?? name} ${input.value}%`).join(' · ')}`}
      {data.flag === 'BELOW_THRESHOLD' && ' · below 75 and the test is near'} · Advisory only
    </span>}
  </>
}

function RtoActions({ record, onOpen }: { record: RtoRecord; onOpen: (kind: 'setup' | 'book' | 'result') => void }) {
  const { status } = record.case
  const blocker = bookingBlocker(record)
  return <>
    {status === 'TEST_BOOKED'
      ? <Can action="rto.result.edit"><button type="button" className="rto-result-button" onClick={() => onOpen('result')}>Record result</button></Can>
      : status !== 'PASSED' && <Can action="rto.date.edit">
        <button type="button" className="rto-result-button" onClick={() => onOpen('setup')}>LL dates and car</button>
        <button type="button" className="rto-book-button" disabled={Boolean(blocker)} title={blocker} onClick={() => onOpen('book')}>{status === 'FAILED' ? 'Rebook test' : 'Book test'}</button>
        {blocker && <span className="rto-disabled-reason">{blocker}</span>}
      </Can>}
    {status !== 'PASSED' && <ReadinessScore enrollmentId={record.case.enrollment_id} />}
  </>
}

function RtoLearnerCard({ record, onOpen }: { record: RtoRecord; onOpen: (kind: 'setup' | 'book' | 'result') => void }) {
  const { learner, case: item } = record
  const days = item.days_until_expiry
  const progress = Math.max(0, Math.min(1, (days ?? 0) / 180))
  return (
    <article className="rto-learner-card" aria-label={`${learner.name}, ${stageLabels[item.status]}`}>
      <div className="rto-card-topline">
        <span className="rto-card-area">{learner.area}</span>
        <span className={`rto-state-chip rto-state-chip--${chipOf(item)}`}>{licenceOf(item)}</span>
      </div>
      <div className="rto-card-identity">
        <div><h3>{learner.name}</h3><span>{learner.course?.name}</span></div>
        {days !== null && <div className={`rto-countdown-ring rto-countdown-ring--${chipOf(item)}`} style={{ background: `conic-gradient(currentColor ${progress * 360}deg, #e8ede9 0deg)` }} aria-label={`${days} days until the licence expires`}>
          <span>{days}</span><small>days</small>
        </div>}
      </div>
      <div className="rto-date-list">
        <div><span>LL issued</span><strong>{dateOf(item.ll_issue_date)}</strong></div>
        <div><span>Eligible from</span><strong>{dateOf(item.ll_eligibility_date)}</strong></div>
        <div><span>LL expires</span><strong>{dateOf(item.ll_expiry_date)}</strong></div>
        <div><span>Practice car</span><strong>{record.car?.name ?? 'Not chosen'}</strong></div>
      </div>
      {item.status === 'TEST_BOOKED' && <div className="rto-booking-summary"><CalendarDays size={13} /><span>{bookingText(record)}</span></div>}
      <footer className="rto-card-actions"><RtoActions onOpen={onOpen} record={record} /></footer>
    </article>
  )
}

function RtoTable({ records, onOpen }: { records: RtoRecord[]; onOpen: (kind: 'setup' | 'book' | 'result', record: RtoRecord) => void }) {
  return (
    <div className="rto-table-scroll">
      <table className="rto-table">
        <thead><tr>
          <th>Learner</th><th>Pipeline step</th><th>LL issue</th><th>Eligible from</th><th>Expires</th><th>Days left</th><th>State</th><th>Test / result</th>
        </tr></thead>
        <tbody>
          {records.map((record) => {
            const { learner, case: item } = record
            return (
              <tr key={item.id}>
                <td>
                  <strong>{learner.name}</strong><small>{learner.area}</small>
                  {item.days_until_expiry !== null && <span aria-label="Learner licence validity elapsed" className="rto-window-track" role="img"><span style={{ width: `${Math.max(0, Math.min(1, (180 - item.days_until_expiry) / 180)) * 100}%` }} /></span>}
                </td>
                <td><span className={`rto-stage-chip rto-stage-chip--${item.status.toLowerCase()}`}>{stageLabels[item.status]}</span></td>
                <td>{dateOf(item.ll_issue_date)}</td>
                <td>{dateOf(item.ll_eligibility_date)}</td>
                <td>{dateOf(item.ll_expiry_date)}</td>
                <td className={(item.days_until_expiry ?? 0) < 0 ? 'is-expired' : ''}>{item.days_until_expiry ?? '—'}</td>
                <td><span className={`rto-state-label rto-state-label--${chipOf(item)}`}><i />{licenceOf(item)}</span></td>
                <td><RtoActions onOpen={(kind) => onOpen(kind, record)} record={record} />{bookingText(record) && <small className="rto-table-booking">{bookingText(record)}</small>}</td>
              </tr>
            )
          })}
          {!records.length && <tr><td colSpan={8}>No RTO cases yet. Open one above.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

type DialogProps = { record: RtoRecord; error: Error | null; isPending: boolean; onClose: () => void }

function SetupDialog({ record, cars, error, isPending, onClose, onSave }: DialogProps & { cars: Vehicle[]; onSave: (issueDate: string, expiryDate: string, carId: string) => void }) {
  const [issueDate, setIssueDate] = useState(record.case.ll_issue_date ?? '')
  const [expiryDate, setExpiryDate] = useState(record.case.ll_expiry_date ?? '')
  const [carId, setCarId] = useState(record.case.assigned_practice_vehicle_id ?? '')
  return (
    <section className="rto-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <form className="rto-dialog" role="dialog" aria-modal="true" aria-labelledby="rto-setup-title" onSubmit={(event) => { event.preventDefault(); onSave(issueDate, expiryDate, carId) }}>
        <header className="rto-dialog-header">
          <div><p className="rto-eyebrow">Test preparation</p><h2 id="rto-setup-title">Learner licence and car</h2><p>{record.learner.name}</p></div>
          <button type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="rto-form-grid">
          <label className="rto-form-field">LL issue date<input type="date" max={schoolDate()} required value={issueDate} onChange={(event) => setIssueDate(event.target.value)} /></label>
          <label className="rto-form-field">LL expiry (blank: 6 months)<input type="date" min={issueDate} value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} /></label>
        </div>
        <label className="rto-form-field">Practice car, also used for the test
          <select value={carId} onChange={(event) => setCarId(event.target.value)}>
            <option value="">Not chosen yet</option>
            {cars.map((car) => <option key={car.id} value={car.id}>{car.name} · {car.model}</option>)}
          </select>
        </label>
        {error && <p className="rto-form-error" role="alert">{error.message}</p>}
        <footer className="rto-dialog-actions">
          <button type="button" className="rto-secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="rto-primary-button" disabled={isPending}><Check size={15} /> Save</button>
        </footer>
      </form>
    </section>
  )
}

function TestBookingDialog({ record, instructors, error, isPending, onClose, onSave }: DialogProps & { instructors: Instructor[]; onSave: (instructorId: string, startAt: string, minutes: number) => void }) {
  const today = schoolDate()
  const eligible = record.case.ll_eligibility_date ?? today
  const minDate = today > eligible ? today : eligible
  const [date, setDate] = useState(minDate)
  const [time, setTime] = useState('11:00')
  const [minutes, setMinutes] = useState(90)
  const [instructorId, setInstructorId] = useState('')
  const balance = Number(record.learner.billing?.due ?? 0)

  return (
    <section className="rto-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <form className="rto-dialog" role="dialog" aria-modal="true" aria-labelledby="rto-booking-title" onSubmit={(event) => { event.preventDefault(); onSave(instructorId, toInstant(date, time), minutes) }}>
        <header className="rto-dialog-header">
          <div><p className="rto-eyebrow">Test appointment</p><h2 id="rto-booking-title">Book RTO test</h2><p>{record.learner.name} · {record.car?.name} · LL valid through {dateOf(record.case.ll_expiry_date)}</p></div>
          <button type="button" aria-label="Close test booking" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="rto-form-grid">
          <label className="rto-form-field">Test date<input type="date" min={minDate} max={record.case.ll_expiry_date ?? undefined} value={date} required onChange={(event) => setDate(event.target.value)} /></label>
          <label className="rto-form-field">Start time<input type="time" value={time} required onChange={(event) => setTime(event.target.value)} /></label>
          <label className="rto-form-field">Length
            <select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>{[60, 90, 120, 180].map((value) => <option key={value} value={value}>{value} minutes</option>)}</select>
          </label>
          <label className="rto-form-field">Instructor
            <select required value={instructorId} onChange={(event) => setInstructorId(event.target.value)}>
              <option value="">Choose an instructor</option>
              {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name}</option>)}
            </select>
          </label>
        </div>
        <div className={`rto-balance-notice ${balance > 0 ? 'has-balance' : 'is-clear'}`}>
          <span>{balance > 0 ? <AlertTriangle size={16} /> : <CircleCheck size={16} />}</span>
          <div><strong>{balance > 0 ? `Balance due: ₹${balance.toLocaleString('en-IN')}` : 'No outstanding balance'}</strong><small>{balance > 0 ? 'Please settle the balance before the test date.' : 'Learner account is clear for test booking.'}</small></div>
        </div>
        {error && <p className="rto-form-error" role="alert">{error.message}</p>}
        <footer className="rto-dialog-actions">
          <button type="button" className="rto-secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="rto-primary-button" disabled={isPending}><CalendarDays size={15} /> Confirm test</button>
        </footer>
      </form>
    </section>
  )
}

function PostTestDialog({
  record,
  error,
  isPending,
  onClose,
  onSave,
}: {
  record: RtoRecord
  error: Error | null
  isPending: boolean
  onClose: () => void
  onSave: (passed: boolean) => void
}) {
  const [result, setResult] = useState<'PASSED' | 'FAILED' | null>(null)

  return (
    <section className="rto-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="rto-dialog rto-result-dialog" role="dialog" aria-modal="true" aria-labelledby="rto-result-title">
        <header className="rto-dialog-header">
          <div><p className="rto-eyebrow">Post-test follow-up</p><h2 id="rto-result-title">Record test result</h2><p>{record.learner.name}</p></div>
          <button type="button" aria-label="Close result dialog" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="rto-result-choices">
          <button type="button" className={`rto-result-choice rto-result-choice--pass ${result === 'PASSED' ? 'is-selected' : ''}`} onClick={() => setResult('PASSED')}>
            <CircleCheck size={20} /><strong>Pass</strong><span>The learner has their driving licence.</span>
          </button>
          <button type="button" className={`rto-result-choice rto-result-choice--fail ${result === 'FAILED' ? 'is-selected' : ''}`} onClick={() => setResult('FAILED')}>
            <AlertTriangle size={20} /><strong>Fail</strong><span>The learner can practise and book the test again.</span>
          </button>
        </div>
        {result === 'FAILED' && (
          <div className="rto-outcome-detail rto-outcome-detail--fail">
            <p>Book extra lessons from the learner’s record, then book a new test while the LL is valid.</p>
          </div>
        )}
        {error && <p className="rto-form-error" role="alert">{error.message}</p>}
        <footer className="rto-dialog-actions">
          <button type="button" className="rto-secondary-button" onClick={onClose}>Cancel</button>
          <button type="button" className="rto-primary-button" disabled={!result || isPending} onClick={() => onSave(result === 'PASSED')}>
            <Check size={15} /> Save result
          </button>
        </footer>
      </section>
    </section>
  )
}

export default RtoPipelinePage
