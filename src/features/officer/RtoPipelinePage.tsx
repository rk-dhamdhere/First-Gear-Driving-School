import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CircleCheck,
  List,
  MessageSquare,
  Route,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { PageHeader } from '@/components/shared/PageHeader'
import { Can } from '@/components/shared/Can'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'
import { useAudit } from '@/hooks/useAudit'
import type { MockInstructor, MockLearnerLicenceDate, MockVehicle } from '@/mocks/types'
import '@/styles/officer-rto.css'
import '@/styles/officer-screens.css'

type RtoStage = 'DOCUMENTS_PENDING' | 'WAITING' | 'ELIGIBLE' | 'TEST_BOOKED' | 'PASSED' | 'FAILED'
type LicenceState = 'Waiting' | 'Eligible' | 'Expiring soon' | 'Expired'
type TestBooking = { date: string; vehicleId: string; instructorId: string }
type RtoOutcome = { result: 'PASSED' | 'FAILED'; extraLessons: number }
type RtoRecord = MockLearnerLicenceDate & {
  stage: RtoStage
  issueDate: string
  eligibilityDate: string
  expiryDate: string
  daysRemaining: number
  licenceState: LicenceState
  balanceDue: number
  booking?: TestBooking
  outcome?: RtoOutcome
}

const stages: RtoStage[] = ['DOCUMENTS_PENDING', 'WAITING', 'ELIGIBLE', 'TEST_BOOKED', 'PASSED', 'FAILED']
const stageLabels: Record<RtoStage, string> = {
  DOCUMENTS_PENDING: 'Documents pending',
  WAITING: 'Waiting',
  ELIGIBLE: 'Eligible',
  TEST_BOOKED: 'Test booked',
  PASSED: 'Passed',
  FAILED: 'Failed',
}
const issueAgeDays = [5, 15, 45, 165, 178, 170, 10, 20, 160, 170, 200, 220]

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function parseDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

function formatDate(value: Date) {
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

function shiftDate(value: string, days: number) {
  const date = parseDate(value)
  date.setDate(date.getDate() + days)
  return formatDate(date)
}

function addMonths(value: string, months: number) {
  const date = parseDate(value)
  date.setMonth(date.getMonth() + months)
  return formatDate(date)
}

function daysBetween(later: string, earlier: string) {
  return Math.round((parseDate(later).getTime() - parseDate(earlier).getTime()) / 86_400_000)
}

function prettyDate(value: string) {
  return parseDate(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function getLicenceState(today: string, eligibilityDate: string, expiryDate: string, daysRemaining: number): LicenceState {
  if (today < eligibilityDate) return 'Waiting'
  if (today > expiryDate) return 'Expired'
  if (daysRemaining <= 30) return 'Expiring soon'
  return 'Eligible'
}

function getBookReason(record: RtoRecord, today: string) {
  if (record.licenceState === 'Waiting') return `Eligible from ${prettyDate(record.eligibilityDate)}.`
  if (record.licenceState === 'Expired') return `Learner licence expired on ${prettyDate(record.expiryDate)}.`
  if (record.stage === 'TEST_BOOKED') return 'A test is already booked.'
  if (record.stage === 'PASSED') return 'This learner has already passed the RTO test.'
  if (record.stage === 'DOCUMENTS_PENDING') return 'Complete pending documents before booking.'
  if (today > record.expiryDate) return `Learner licence expired on ${prettyDate(record.expiryDate)}.`
  return ''
}

function RtoPipelinePage() {
  const audit = useAudit()
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['officer-rto-pipeline'],
    queryFn: async () => {
      const [today, licenceDates, payments, vehicles, instructors] = await Promise.all([
        api.getToday(),
        api.getLearnerLicenceDates(),
        api.getPayments(),
        api.getVehicles(),
        api.getInstructors(),
      ])
      return { today, licenceDates, payments, vehicles, instructors }
    },
  })
  const [stageOverrides, setStageOverrides] = useState<Partial<Record<string, RtoStage>>>({})
  const [bookings, setBookings] = useState<Record<string, TestBooking>>({})
  const [outcomes, setOutcomes] = useState<Record<string, RtoOutcome>>({})
  const [boardMode, setBoardMode] = useState<'board' | 'table'>('table')
  const [bookingLearnerId, setBookingLearnerId] = useState<string | null>(null)
  const [resultLearnerId, setResultLearnerId] = useState<string | null>(null)
  const [draggedLearnerId, setDraggedLearnerId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')

  const records = useMemo(() => {
    if (!data) return []
    return data.licenceDates.map((licence, index) => {
      const issueDate = shiftDate(data.today, -(issueAgeDays[index % issueAgeDays.length]))
      const eligibilityDate = shiftDate(issueDate, 30)
      const expiryDate = addMonths(issueDate, 6)
      const daysRemaining = daysBetween(expiryDate, data.today)
      const stage = stageOverrides[licence.learnerId] ?? stages[index % stages.length]
      const balanceDue = data.payments
        .filter((payment) => payment.learnerId === licence.learnerId && payment.status !== 'PAID')
        .reduce((sum, payment) => sum + payment.amount, 0)
      return {
        ...licence,
        stage,
        issueDate,
        eligibilityDate,
        expiryDate,
        daysRemaining,
        licenceState: getLicenceState(data.today, eligibilityDate, expiryDate, daysRemaining),
        balanceDue,
        booking: bookings[licence.learnerId],
        outcome: outcomes[licence.learnerId],
      }
    })
  }, [data, stageOverrides, bookings, outcomes])

  const expiringCount = records.filter((record) => record.daysRemaining >= 0 && record.daysRemaining <= 30).length
  const bookingRecord = records.find((record) => record.learnerId === bookingLearnerId)
  const resultRecord = records.find((record) => record.learnerId === resultLearnerId)
  const cars = data?.vehicles.filter((vehicle) => vehicle.type === 'CAR' && vehicle.status !== 'MAINTENANCE') ?? []

  function canBook(record: RtoRecord) {
    return Boolean(data && record.licenceState !== 'Waiting'
      && record.licenceState !== 'Expired'
      && record.stage !== 'DOCUMENTS_PENDING'
      && record.stage !== 'TEST_BOOKED'
      && record.stage !== 'PASSED')
  }

  function updateStage(learnerId: string, stage: RtoStage) {
    setStageOverrides((current) => ({ ...current, [learnerId]: stage }))
  }

  function bookTest(learnerId: string) {
    const record = records.find((item) => item.learnerId === learnerId)
    if (record && canBook(record)) setBookingLearnerId(learnerId)
  }

  function moveCard(learnerId: string, stage: RtoStage) {
    if (draggedLearnerId && draggedLearnerId !== learnerId) updateStage(draggedLearnerId, stage)
    setDraggedLearnerId(null)
  }

  function recordOutcome(learnerId: string, result: 'PASSED' | 'FAILED', extraLessons: number) {
    const learner = records.find((record) => record.learnerId === learnerId)
    setOutcomes((current) => ({ ...current, [learnerId]: { result, extraLessons } }))
    updateStage(learnerId, result)
    audit({
      action: 'RTO test result recorded',
      entityType: 'learner',
      entityId: learnerId,
      entityLabel: learner?.learnerName ?? `Learner ${learnerId}`,
      before: learner?.outcome ? { result: learner.outcome.result, extraLessons: learner.outcome.extraLessons } : null,
      after: { result, extraLessons: result === 'FAILED' ? extraLessons : 0 },
      reason: result === 'PASSED' ? 'RTO pass result recorded.' : `RTO fail result recorded; ${extraLessons} extra lessons recommended.`,
    })
    setNotice(result === 'PASSED'
      ? `${learner?.learnerName} passed. A review request and next-course offer are ready.`
      : `${learner?.learnerName} needs ${extraLessons} extra lessons before rebooking.`)
    setResultLearnerId(null)
  }

  const pageState = (isPending || isError || !data) && <PageQueryState
    className="officer-rto-page"
    error={isError || !data ? error ?? new Error('The RTO pipeline is unavailable.') : undefined}
    errorTitle="Could not load the RTO pipeline"
    isPending={isPending}
    loadingLabel="Loading learner licence pipeline"
    onRetry={() => { void refetch() }}
  />
  if (pageState) return pageState
  if (!data) return <PageQueryState className="officer-rto-page" error={error ?? new Error('The RTO pipeline is unavailable.')} errorTitle="Could not load the RTO pipeline" isPending={false} loadingLabel="Loading learner licence pipeline" onRetry={() => { void refetch() }} />
  if (!records.length) return <main className="officer-rto-page"><EmptyState description="There are no learners in the learner-licence pipeline." title="No RTO records" /></main>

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
        <div><strong>{expiringCount} LLs expiring within 30 days</strong><p>Review upcoming learner-licence deadlines and book eligible tests in time.</p></div>
        <span className="rto-alert-period">NEXT 30 DAYS</span>
      </section>

      {notice && (
        <div className="rto-success-notice" role="status">
          <CircleCheck size={17} /><span>{notice}</span>
          <button type="button" aria-label="Dismiss update" onClick={() => setNotice('')}><X size={15} /></button>
        </div>
      )}

      <nav className="rto-stepper" aria-label="RTO pipeline steps">
        {stages.map((stage, index) => (
          <div className="rto-stepper-item" key={stage}>
            <span>{String(index + 1).padStart(2, '0')}</span><strong>{stageLabels[stage]}</strong>
            {index < stages.length - 1 && <i />}
          </div>
        ))}
      </nav>

      {boardMode === 'board' ? (
        <div className="rto-board" aria-label="RTO kanban board">
          {stages.map((stage, index) => {
            const stageRecords = records.filter((record) => record.stage === stage)
            return (
              <section
                className={`rto-lane rto-lane--${stage.toLowerCase()}`}
                key={stage}
                aria-labelledby={`rto-lane-${stage}`}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => moveCard('', stage)}
              >
                <header className="rto-lane-header">
                  <span className="rto-lane-step">{String(index + 1).padStart(2, '0')}</span>
                  <h2 id={`rto-lane-${stage}`}>{stageLabels[stage]}</h2>
                  <span className="rto-lane-count">{stageRecords.length}</span>
                </header>
                <div className="rto-lane-cards">
                  {stageRecords.map((record) => {
                    const reason = getBookReason(record, data.today)
                    return (
                      <RtoLearnerCard
                        key={record.learnerId}
                        record={record}
                        bookingReason={reason}
                        canBook={canBook(record)}
                        vehicles={data.vehicles}
                        instructors={data.instructors}
                        onBook={() => bookTest(record.learnerId)}
                        onRecordResult={() => setResultLearnerId(record.learnerId)}
                        onRebook={() => bookTest(record.learnerId)}
                        onDragStart={() => setDraggedLearnerId(record.learnerId)}
                      />
                    )
                  })}
                  {!stageRecords.length && <div className="rto-lane-empty">Drop learners here</div>}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        <RtoTable
          records={records}
          today={data.today}
          vehicles={data.vehicles}
          instructors={data.instructors}
          onBook={bookTest}
          onRecordResult={setResultLearnerId}
        />
      )}

      {bookingRecord && (
        <TestBookingDialog
          record={bookingRecord}
          today={data.today}
          cars={cars}
          instructors={data.instructors}
          onClose={() => setBookingLearnerId(null)}
          onSave={(booking) => {
            setBookings((current) => ({ ...current, [bookingRecord.learnerId]: booking }))
            updateStage(bookingRecord.learnerId, 'TEST_BOOKED')
            audit({
              action: 'RTO test booked',
              entityType: 'learner',
              entityId: bookingRecord.learnerId,
              entityLabel: bookingRecord.learnerName,
              before: { stage: bookingRecord.stage },
              after: { stage: 'TEST_BOOKED', date: booking.date, vehicleId: booking.vehicleId, instructorId: booking.instructorId },
              reason: 'RTO test booking saved by officer.',
            })
            setNotice(`RTO test booked for ${bookingRecord.learnerName} on ${prettyDate(booking.date)}.`)
            setBookingLearnerId(null)
          }}
        />
      )}

      {resultRecord && (
        <PostTestDialog
          record={resultRecord}
          onClose={() => setResultLearnerId(null)}
          onSave={(result, extraLessons) => recordOutcome(resultRecord.learnerId, result, extraLessons)}
        />
      )}
    </main>
  )
}

function RtoLearnerCard({
  record,
  bookingReason,
  canBook,
  vehicles,
  instructors,
  onBook,
  onRecordResult,
  onRebook,
  onDragStart,
}: {
  record: RtoRecord
  bookingReason: string
  canBook: boolean
  vehicles: MockVehicle[]
  instructors: MockInstructor[]
  onBook: () => void
  onRecordResult: () => void
  onRebook: () => void
  onDragStart: () => void
}) {
  const progress = Math.max(0, Math.min(1, record.daysRemaining / 180))
  const car = record.booking ? vehicles.find((vehicle) => vehicle.id === record.booking?.vehicleId) : undefined
  const instructor = record.booking ? instructors.find((item) => item.id === record.booking?.instructorId) : undefined
  const buttonTitle = canBook ? '' : bookingReason

  return (
    <article
      className="rto-learner-card"
      draggable
      onDragStart={onDragStart}
      aria-label={`${record.learnerName}, ${stageLabels[record.stage]}`}
    >
      <div className="rto-card-topline">
        <span className="rto-card-area">{record.area}</span>
        <span className={`rto-state-chip rto-state-chip--${record.licenceState.toLowerCase().replace(/\s/g, '-')}`}>{record.licenceState}</span>
      </div>
      <div className="rto-card-identity">
        <div>
          <h3>{record.learnerName}</h3>
          <span>{record.learnerId}</span>
        </div>
        <div className={`rto-countdown-ring rto-countdown-ring--${record.licenceState.toLowerCase().replace(/\s/g, '-')}`} style={{ background: `conic-gradient(currentColor ${progress * 360}deg, #e8ede9 0deg)` }} aria-label={`${record.daysRemaining} days remaining`}>
          <span>{record.daysRemaining}</span>
          <small>days</small>
        </div>
      </div>
      <div className="rto-date-list">
        <div><span>LL issued</span><strong>{prettyDate(record.issueDate)}</strong></div>
        <div><span>Eligible from</span><strong>{prettyDate(record.eligibilityDate)}</strong></div>
        <div><span>LL expires</span><strong>{prettyDate(record.expiryDate)}</strong></div>
      </div>
      <p className={`rto-days-remaining ${record.licenceState === 'Expired' ? 'is-expired' : ''}`}>
        {record.daysRemaining >= 0 ? `${record.daysRemaining} days remaining` : `Expired ${Math.abs(record.daysRemaining)} days ago`}
      </p>
      {record.booking && (
        <div className="rto-booking-summary">
          <CalendarDays size={13} /><span>{prettyDate(record.booking.date)}</span>
          <small>{car?.registration} · {instructor?.name}</small>
        </div>
      )}
      {record.outcome?.result === 'FAILED' && (
        <div className="rto-fail-summary"><AlertTriangle size={13} />{record.outcome.extraLessons} extra lessons recommended</div>
      )}
      {record.outcome?.result === 'PASSED' && (
        <div className="rto-pass-summary"><CircleCheck size={13} />Review request + next-course offer ready</div>
      )}
      <footer className="rto-card-actions">
        <Can action="rto.date.edit"><button type="button" className="rto-book-button" disabled={!canBook} title={buttonTitle} onClick={record.stage === 'FAILED' ? onRebook : onBook}>
          {record.stage === 'FAILED' ? 'Rebook test' : 'Book test'}
        </button></Can>
        {record.stage === 'TEST_BOOKED' && <Can action="rto.result.edit"><button type="button" className="rto-result-button" onClick={onRecordResult}>Record result</button></Can>}
        {!canBook && <span className="rto-disabled-reason" title={buttonTitle}>{buttonTitle}</span>}
      </footer>
    </article>
  )
}

function RtoTable({
  records,
  today,
  vehicles,
  instructors,
  onBook,
  onRecordResult,
}: {
  records: RtoRecord[]
  today: string
  vehicles: MockVehicle[]
  instructors: MockInstructor[]
  onBook: (learnerId: string) => void
  onRecordResult: (learnerId: string) => void
}) {
  return (
    <div className="rto-table-scroll">
      <table className="rto-table">
        <thead><tr>
          <th>Learner</th><th>LL issue</th><th>Eligible from</th><th>Expires</th><th>Days left</th><th>State</th><th>Test / result</th>
        </tr></thead>
        <tbody>
          {records.map((record) => {
            const canBook = record.licenceState !== 'Waiting' && record.licenceState !== 'Expired'
              && record.stage !== 'DOCUMENTS_PENDING' && record.stage !== 'TEST_BOOKED' && record.stage !== 'PASSED'
            const reason = getBookReason(record, today)
            const vehicle = vehicles.find((item) => item.id === record.booking?.vehicleId)
            const instructor = instructors.find((item) => item.id === record.booking?.instructorId)
            return (
              <tr key={record.learnerId}>
                <td>
                  <strong>{record.learnerName}</strong><small>{record.area}</small>
                  <span className="rto-window-track" aria-label="Learner licence validity elapsed"><span style={{ width: `${Math.max(0, Math.min(1, (180 - record.daysRemaining) / 180)) * 100}%` }} /></span>
                </td>
                <td>{prettyDate(record.issueDate)}</td>
                <td>{prettyDate(record.eligibilityDate)}</td>
                <td>{prettyDate(record.expiryDate)}</td>
                <td className={record.daysRemaining < 0 ? 'is-expired' : ''}>{record.daysRemaining}</td>
                <td><span className={`rto-state-label rto-state-label--${record.licenceState.toLowerCase().replace(/\s/g, '-')}`}><i />{record.licenceState}</span></td>
                <td>
                  {record.stage === 'TEST_BOOKED'
                    ? <Can action="rto.result.edit"><button type="button" className="rto-table-action" onClick={() => onRecordResult(record.learnerId)}>Record result</button></Can>
                    : record.stage === 'PASSED'
                      ? <span className="rto-table-result">Passed</span>
                      : <Can action="rto.date.edit"><button type="button" className="rto-table-action" disabled={!canBook} title={reason} onClick={() => onBook(record.learnerId)}>{record.stage === 'FAILED' ? 'Rebook test' : 'Book test'}</button></Can>}
                  {record.booking && <small className="rto-table-booking">{vehicle?.registration} · {instructor?.name}</small>}
                  {!canBook && record.stage !== 'TEST_BOOKED' && record.stage !== 'PASSED' && <small className="rto-table-booking-reason">{reason}</small>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function TestBookingDialog({
  record,
  today,
  cars,
  instructors,
  onClose,
  onSave,
}: {
  record: RtoRecord
  today: string
  cars: MockVehicle[]
  instructors: MockInstructor[]
  onClose: () => void
  onSave: (booking: TestBooking) => void
}) {
  const minDate = today > record.eligibilityDate ? today : record.eligibilityDate
  const [date, setDate] = useState(minDate)
  const [vehicleId, setVehicleId] = useState(cars.find((car) => car.status === 'AVAILABLE')?.id ?? cars[0]?.id ?? '')
  const [instructorId, setInstructorId] = useState(instructors.find((item) => item.status === 'AVAILABLE')?.id ?? instructors[0]?.id ?? '')
  const [errorMessage, setErrorMessage] = useState('')

  return (
    <section className="rto-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <form className="rto-dialog" role="dialog" aria-modal="true" aria-labelledby="rto-booking-title" onSubmit={(event) => {
        event.preventDefault()
        if (date < minDate || date > record.expiryDate) {
          setErrorMessage(`Choose a date between ${prettyDate(minDate)} and ${prettyDate(record.expiryDate)}.`)
          return
        }
        onSave({ date, vehicleId, instructorId })
      }}>
        <header className="rto-dialog-header">
          <div><p className="rto-eyebrow">Test appointment</p><h2 id="rto-booking-title">Book RTO test</h2><p>{record.learnerName} · LL valid through {prettyDate(record.expiryDate)}</p></div>
          <button type="button" aria-label="Close test booking" onClick={onClose}><X size={18} /></button>
        </header>
        <label className="rto-form-field">Test date
          <input type="date" min={minDate} max={record.expiryDate} value={date} required onChange={(event) => setDate(event.target.value)} />
        </label>
        <div className="rto-form-grid">
          <label className="rto-form-field">Test-day practice car
            <select required value={vehicleId} onChange={(event) => setVehicleId(event.target.value)}>
              {cars.map((car) => <option key={car.id} value={car.id}>{car.registration} · {car.model}</option>)}
            </select>
          </label>
          <label className="rto-form-field">Assigned instructor
            <select required value={instructorId} onChange={(event) => setInstructorId(event.target.value)}>
              {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name}</option>)}
            </select>
          </label>
        </div>
        <div className={`rto-balance-notice ${record.balanceDue > 0 ? 'has-balance' : 'is-clear'}`}>
          <span>{record.balanceDue > 0 ? <AlertTriangle size={16} /> : <CircleCheck size={16} />}</span>
          <div><strong>{record.balanceDue > 0 ? `Balance due: ₹${record.balanceDue.toLocaleString('en-IN')}` : 'No outstanding balance'}</strong><small>{record.balanceDue > 0 ? 'Please settle the balance before the test date.' : 'Learner account is clear for test booking.'}</small></div>
        </div>
        {errorMessage && <p className="rto-form-error" role="alert">{errorMessage}</p>}
        <footer className="rto-dialog-actions">
          <button type="button" className="rto-secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="rto-primary-button"><CalendarDays size={15} /> Confirm test</button>
        </footer>
      </form>
    </section>
  )
}

function PostTestDialog({
  record,
  onClose,
  onSave,
}: {
  record: RtoRecord
  onClose: () => void
  onSave: (result: 'PASSED' | 'FAILED', extraLessons: number) => void
}) {
  const [result, setResult] = useState<'PASSED' | 'FAILED' | null>(null)
  const [extraLessons, setExtraLessons] = useState(3)

  return (
    <section className="rto-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="rto-dialog rto-result-dialog" role="dialog" aria-modal="true" aria-labelledby="rto-result-title">
        <header className="rto-dialog-header">
          <div><p className="rto-eyebrow">Post-test follow-up</p><h2 id="rto-result-title">Record test result</h2><p>{record.learnerName}</p></div>
          <button type="button" aria-label="Close result dialog" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="rto-result-choices">
          <button type="button" className={`rto-result-choice rto-result-choice--pass ${result === 'PASSED' ? 'is-selected' : ''}`} onClick={() => setResult('PASSED')}>
            <CircleCheck size={20} /><strong>Pass</strong><span>Prepare a review request and next-course offer.</span>
          </button>
          <button type="button" className={`rto-result-choice rto-result-choice--fail ${result === 'FAILED' ? 'is-selected' : ''}`} onClick={() => setResult('FAILED')}>
            <AlertTriangle size={20} /><strong>Fail</strong><span>Recommend extra practice and schedule a retest.</span>
          </button>
        </div>
        {result === 'PASSED' && (
          <div className="rto-outcome-detail rto-outcome-detail--pass">
            <MessageSquare size={16} /><span>Review request ready to send. Offer a refresher or next-course package.</span>
          </div>
        )}
        {result === 'FAILED' && (
          <div className="rto-outcome-detail rto-outcome-detail--fail">
            <label className="rto-form-field">Recommended extra lessons
              <select value={extraLessons} onChange={(event) => setExtraLessons(Number(event.target.value))}>
                {[1, 2, 3, 4, 5].map((count) => <option key={count} value={count}>{count} lessons</option>)}
              </select>
            </label>
            <p>After the extra lessons, rebook a test while the LL is valid.</p>
          </div>
        )}
        <footer className="rto-dialog-actions">
          <button type="button" className="rto-secondary-button" onClick={onClose}>Cancel</button>
          <button type="button" className="rto-primary-button" disabled={!result} onClick={() => result && onSave(result, extraLessons)}>
            <Check size={15} /> Save result
          </button>
        </footer>
      </section>
    </section>
  )
}

export default RtoPipelinePage
