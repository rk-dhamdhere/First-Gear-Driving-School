import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ClipboardList,
  Fuel,
  Gauge,
  Plus,
  Wrench,
} from 'lucide-react'
import { api } from '@/lib/api'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import type { MockInstructor, MockLearner, MockLesson, MockVehicle } from '@/mocks/types'
import '@/styles/officer-fleet.css'

type FleetTab = 'vehicles' | 'service' | 'fuel' | 'fines'
type PaperKind = 'RC' | 'Insurance' | 'PUC'
type PaperRecord = { kind: PaperKind; dueDate: string }
type FleetVehicle = MockVehicle & { odometer: number; papers: PaperRecord[] }
type ServiceRecord = { id: string; vehicleId: string; date: string; service: string; odometer: number; cost: number; notes: string }
type FuelRecord = { id: string; vehicleId: string; date: string; odometer: number; litres: number; amount: number }
type FineRecord = { id: string; vehicleId: string; date: string; time: string; amount: number; reason: string; demoConflict?: boolean }
type FineAttribution = { state: 'attributed' | 'conflict' | 'missing'; driverNames: string[]; lessonNames: string[] }

const paperKinds: PaperKind[] = ['RC', 'Insurance', 'PUC']
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dateOffset(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number)
  const result = new Date(year, month - 1, day, 12)
  result.setDate(result.getDate() + days)
  return localDate(result)
}

function daysUntil(dueDate: string, today: string) {
  const [year, month, day] = dueDate.split('-').map(Number)
  const [todayYear, todayMonth, todayDay] = today.split('-').map(Number)
  return Math.round((new Date(year, month - 1, day, 12).getTime() - new Date(todayYear, todayMonth - 1, todayDay, 12).getTime()) / 86_400_000)
}

function prettyDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${date}T12:00:00`))
}

function buildVehicles(vehicles: MockVehicle[], today: string): FleetVehicle[] {
  const offsets = [-18, 7, 24, 45, 82, 125, 210, 330, 18, 90, 150, 280]
  return vehicles.map((vehicle, index) => ({
    ...vehicle,
    odometer: 18_400 + index * 2_730,
    papers: paperKinds.map((kind, paperIndex) => ({
      kind,
      dueDate: dateOffset(today, offsets[(index * 2 + paperIndex * 3) % offsets.length]),
    })),
  }))
}

function serviceSeeds(vehicles: MockVehicle[], today: string): ServiceRecord[] {
  return vehicles.slice(0, 4).map((vehicle, index) => ({
    id: `service-seed-${vehicle.id}`,
    vehicleId: vehicle.id,
    date: dateOffset(today, -(index * 8 + 4)),
    service: ['Periodic service', 'Brake inspection', 'Oil and filter change', 'Tyre rotation'][index],
    odometer: 18_000 + index * 3_120,
    cost: [4200, 850, 2600, 1100][index],
    notes: ['Scheduled maintenance', 'Front brake pads checked', 'Engine oil replaced', 'Tyre pressure and alignment'][index],
  }))
}

function fuelSeeds(vehicles: MockVehicle[], today: string): FuelRecord[] {
  return vehicles.slice(0, 4).map((vehicle, index) => ({
    id: `fuel-seed-${vehicle.id}`,
    vehicleId: vehicle.id,
    date: dateOffset(today, -index),
    odometer: 18_750 + index * 2_540,
    litres: [24, 7, 20, 6][index],
    amount: [2520, 735, 2100, 630][index],
  }))
}

function demoFines(vehicles: MockVehicle[], lessons: MockLesson[], today: string): FineRecord[] {
  const referenceLesson = lessons[0]
  const vehicleForMissing = vehicles.find((vehicle) => vehicle.id !== referenceLesson?.vehicleId) ?? vehicles[0]
  const referenceMinute = referenceLesson ? Number(referenceLesson.startTime.slice(0, 2)) * 60 + Number(referenceLesson.startTime.slice(3)) + 10 : 9 * 60
  const time = `${String(Math.floor(referenceMinute / 60)).padStart(2, '0')}:${String(referenceMinute % 60).padStart(2, '0')}`
  return [
    ...(referenceLesson ? [
      { id: 'fine-demo-match', vehicleId: referenceLesson.vehicleId, date: referenceLesson.date, time, amount: 500, reason: 'Speeding notice' },
      { id: 'fine-demo-conflict', vehicleId: referenceLesson.vehicleId, date: referenceLesson.date, time, amount: 1000, reason: 'Parking notice · demo overlap', demoConflict: true },
    ] : []),
    { id: 'fine-demo-missing', vehicleId: vehicleForMissing?.id ?? '', date: today, time: '18:30', amount: 300, reason: 'Traffic signal notice' },
  ]
}

function resolveAttribution(
  fine: FineRecord,
  lessons: MockLesson[],
  instructors: MockInstructor[],
  learners: MockLearner[],
): FineAttribution {
  const fineMinute = Number(fine.time.slice(0, 2)) * 60 + Number(fine.time.slice(3))
  const matchingLessons = lessons.filter((lesson) => {
    if (lesson.status === 'CANCELLED' || lesson.status === 'NO_SHOW'
      || lesson.vehicleId !== fine.vehicleId || lesson.date !== fine.date) return false
    const startMinute = Number(lesson.startTime.slice(0, 2)) * 60 + Number(lesson.startTime.slice(3))
    return fineMinute >= startMinute && fineMinute < startMinute + lesson.durationMinutes
  })
  if (fine.demoConflict && matchingLessons[0]) {
    matchingLessons.push({
      ...matchingLessons[0],
      id: `${matchingLessons[0].id}-duplicate-demo`,
      instructorId: instructors.find((instructor) => instructor.id !== matchingLessons[0].instructorId)?.id ?? matchingLessons[0].instructorId,
    })
  }
  const driverNames = [...new Set(matchingLessons.map((lesson) => instructors.find((instructor) => instructor.id === lesson.instructorId)?.name ?? 'Unknown driver'))]
  const lessonNames = [...new Set(matchingLessons.map((lesson) => learners.find((learner) => learner.id === lesson.learnerId)?.name ?? 'Learner not found'))]
  if (matchingLessons.length > 1) return { state: 'conflict', driverNames, lessonNames }
  if (!matchingLessons.length) return { state: 'missing', driverNames: [], lessonNames: [] }
  return { state: 'attributed', driverNames, lessonNames }
}

export default function FleetPage() {
  const vehiclesQuery = useQuery({ queryKey: ['officer-fleet-vehicles'], queryFn: api.getVehicles, staleTime: 30_000 })
  const lessonsQuery = useQuery({ queryKey: ['officer-fleet-lessons'], queryFn: api.getCurrentWeekLessons, staleTime: 30_000 })
  const instructorsQuery = useQuery({ queryKey: ['officer-fleet-instructors'], queryFn: api.getInstructors, staleTime: 30_000 })
  const learnersQuery = useQuery({ queryKey: ['officer-fleet-learners'], queryFn: api.getLearners, staleTime: 30_000 })
  const todayQuery = useQuery({ queryKey: ['officer-fleet-today'], queryFn: api.getToday, staleTime: 30_000 })
  const [activeTab, setActiveTab] = useState<FleetTab>('vehicles')
  const [serviceEntries, setServiceEntries] = useState<ServiceRecord[]>([])
  const [fuelEntries, setFuelEntries] = useState<FuelRecord[]>([])
  const [fineEntries, setFineEntries] = useState<FineRecord[] | null>(null)
  const [serviceVehicleId, setServiceVehicleId] = useState('')
  const [serviceDate, setServiceDate] = useState('')
  const [serviceType, setServiceType] = useState('')
  const [serviceOdometer, setServiceOdometer] = useState('')
  const [serviceCost, setServiceCost] = useState('')
  const [serviceNotes, setServiceNotes] = useState('')
  const [fuelVehicleId, setFuelVehicleId] = useState('')
  const [fuelDate, setFuelDate] = useState('')
  const [fuelOdometer, setFuelOdometer] = useState('')
  const [fuelLitres, setFuelLitres] = useState('')
  const [fuelAmount, setFuelAmount] = useState('')
  const [fineVehicleId, setFineVehicleId] = useState('')
  const [fineDate, setFineDate] = useState('')
  const [fineTime, setFineTime] = useState('09:00')
  const [fineAmount, setFineAmount] = useState('')
  const [fineReason, setFineReason] = useState('')
  const [notice, setNotice] = useState('')

  const loaded = vehiclesQuery.data && lessonsQuery.data && instructorsQuery.data && learnersQuery.data && todayQuery.data
  const vehicles = useMemo(() => loaded ? buildVehicles(vehiclesQuery.data, todayQuery.data) : [], [loaded, todayQuery.data, vehiclesQuery.data])
  const vehicleById = useMemo(() => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])), [vehicles])
  const lessonData = useLessonsWithStatus(lessonsQuery.data)
  const instructorData = instructorsQuery.data ?? []
  const learnerData = learnersQuery.data ?? []
  const today = todayQuery.data ?? localDate()
  const services = useMemo(() => [
    ...serviceEntries,
    ...serviceSeeds(vehicles, today),
  ].sort((left, right) => right.date.localeCompare(left.date)), [serviceEntries, today, vehicles])
  const fuels = useMemo(() => [
    ...fuelEntries,
    ...fuelSeeds(vehicles, today),
  ].sort((left, right) => right.date.localeCompare(left.date)), [fuelEntries, today, vehicles])
  const fines = fineEntries ?? demoFines(vehicles, lessonData, today)
  const fineAttributions = new Map(fines.map((fine) => [
    fine.id,
    resolveAttribution(fine, lessonData, instructorData, learnerData),
  ]))
  const papersDue = vehicles.reduce((count, vehicle) =>
    count + vehicle.papers.filter((paper) => daysUntil(paper.dueDate, today) <= 30).length, 0)
  const reviewFines = [...fineAttributions.values()].filter((item) => item.state !== 'attributed').length

  function recordService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const vehicle = vehicleById.get(serviceVehicleId)
    if (!vehicle) return
    setServiceEntries((current) => [{
      id: `service-${Date.now()}`,
      vehicleId: vehicle.id,
      date: serviceDate || today,
      service: serviceType.trim(),
      odometer: Number(serviceOdometer),
      cost: Number(serviceCost) || 0,
      notes: serviceNotes.trim(),
    }, ...current])
    setNotice(`Service log added for ${vehicle.registration}.`)
    setServiceType('')
    setServiceOdometer('')
    setServiceCost('')
    setServiceNotes('')
  }

  function recordFuel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const vehicle = vehicleById.get(fuelVehicleId)
    if (!vehicle) return
    setFuelEntries((current) => [{
      id: `fuel-${Date.now()}`,
      vehicleId: vehicle.id,
      date: fuelDate || today,
      odometer: Number(fuelOdometer),
      litres: Number(fuelLitres),
      amount: Number(fuelAmount),
    }, ...current])
    setNotice(`Fuel entry recorded for ${vehicle.registration}.`)
    setFuelOdometer('')
    setFuelLitres('')
    setFuelAmount('')
  }

  function recordFine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const vehicle = vehicleById.get(fineVehicleId)
    if (!vehicle) return
    const fine: FineRecord = {
      id: `fine-${Date.now()}`,
      vehicleId: vehicle.id,
      date: fineDate,
      time: fineTime,
      amount: Number(fineAmount),
      reason: fineReason.trim(),
    }
    const attribution = resolveAttribution(fine, lessonData, instructorData, learnerData)
    setFineEntries((current) => [fine, ...(current ?? fines)])
    setNotice(attribution.state === 'attributed'
      ? `Fine recorded and attributed to ${attribution.driverNames.join(', ')}.`
      : 'Fine recorded and flagged for attribution review.')
    setFineAmount('')
    setFineReason('')
  }

  const isPending = vehiclesQuery.isPending || lessonsQuery.isPending || instructorsQuery.isPending || learnersQuery.isPending || todayQuery.isPending
  const queryError = vehiclesQuery.error ?? lessonsQuery.error ?? instructorsQuery.error ?? learnersQuery.error ?? todayQuery.error
  const isError = vehiclesQuery.isError || lessonsQuery.isError || instructorsQuery.isError || learnersQuery.isError || todayQuery.isError || !loaded
  const pageState = (isPending || isError) && <PageQueryState
    className="officer-fleet-page"
    error={isError ? queryError ?? new Error('Fleet records are unavailable.') : undefined}
    errorTitle="Could not load fleet records"
    isPending={isPending}
    loadingLabel="Loading fleet records"
    onRetry={() => { void Promise.all([vehiclesQuery.refetch(), lessonsQuery.refetch(), instructorsQuery.refetch(), learnersQuery.refetch(), todayQuery.refetch()]) }}
  />
  if (pageState) return pageState
  if (!vehiclesQuery.data?.length) return <main className="officer-fleet-page"><EmptyState description="No vehicles are available in the fleet register." title="No fleet records" /></main>

  const tabs: { id: FleetTab; label: string; icon: typeof Gauge }[] = [
    { id: 'vehicles', label: 'Vehicles', icon: Gauge },
    { id: 'service', label: 'Service log', icon: Wrench },
    { id: 'fuel', label: 'Fuel log', icon: Fuel },
    { id: 'fines', label: 'Fines', icon: ClipboardList },
  ]

  return (
    <main className="officer-fleet-page">
      <header className="fleet-heading">
        <div><p className="fleet-eyebrow">OFFICER WORKSPACE / OPERATIONS</p><h1>Fleet</h1><p>Vehicles, compliance papers, running costs, and fine attribution.</p></div>
        <div className="fleet-heading-count"><strong>{vehicles.length}</strong><span>vehicles managed</span></div>
      </header>

      {notice && <div className="fleet-notice" role="status"><Check size={16} /><span>{notice}</span><button aria-label="Dismiss update" type="button" onClick={() => setNotice('')}>×</button></div>}

      <section className="fleet-metrics" aria-label="Fleet overview">
        <article><span className="fleet-metric-icon fleet-metric-icon--blue"><Gauge size={17} /></span><div><small>Fleet size</small><strong>{vehicles.length}</strong><span>Cars and scooters</span></div></article>
        <article><span className="fleet-metric-icon fleet-metric-icon--amber"><CalendarDays size={17} /></span><div><small>Papers due soon</small><strong>{papersDue}</strong><span>Expired or due in 30 days</span></div></article>
        <article><span className="fleet-metric-icon fleet-metric-icon--red"><AlertTriangle size={17} /></span><div><small>Fines for review</small><strong>{reviewFines}</strong><span>Missing or conflicting attribution</span></div></article>
      </section>

      <nav className="fleet-tabs" role="tablist" aria-label="Fleet sections">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={activeTab === id} className={activeTab === id ? 'is-active' : ''} onClick={() => setActiveTab(id)}><Icon size={15} />{label}{id === 'fines' && reviewFines > 0 && <span className="fleet-tab-count">{reviewFines}</span>}</button>)}
      </nav>

      {activeTab === 'vehicles' && (
        <section className="fleet-panel">
          <header className="fleet-panel-heading"><div><h2>Vehicle register</h2><p>Current status and statutory paper due dates.</p></div><span className="fleet-caption">PAPER STATUS AS OF {prettyDate(today).toUpperCase()}</span></header>
          <div className="fleet-table-scroll">
            <table className="fleet-table">
              <thead><tr><th>Vehicle</th><th>Type</th><th>Area</th><th>Availability</th><th>RC</th><th>Insurance</th><th>PUC</th><th>Odometer</th></tr></thead>
              <tbody>{vehicles.map((vehicle) => (
                <tr key={vehicle.id}>
                  <td><strong>{vehicle.registration}</strong><small>{vehicle.model}</small></td>
                  <td><span className={`fleet-type-pill fleet-type-pill--${vehicle.type.toLowerCase()}`}>{vehicle.type === 'CAR' ? 'Car' : 'Scooter'}</span></td>
                  <td>{vehicle.area}</td>
                  <td><span className={`fleet-availability fleet-availability--${vehicle.status.toLowerCase()}`}><i />{vehicle.status.replace('_', ' ').toLowerCase()}</span></td>
                  {vehicle.papers.map((paper) => <td key={paper.kind}><PaperBadge paper={paper} today={today} /></td>)}
                  <td>{vehicle.odometer.toLocaleString('en-IN')} km</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'service' && (
        <div className="fleet-log-layout">
          <section className="fleet-panel fleet-log-list">
            <header className="fleet-panel-heading"><div><h2>Service history</h2><p>Maintenance and repair entries by vehicle.</p></div><span className="fleet-record-count">{services.length} entries</span></header>
            <div className="fleet-table-scroll"><table className="fleet-table fleet-table--logs"><thead><tr><th>Date</th><th>Vehicle</th><th>Service</th><th>Odometer</th><th>Cost</th><th>Notes</th></tr></thead><tbody>
              {services.map((entry) => <tr key={entry.id}><td>{prettyDate(entry.date)}</td><td><strong>{vehicleById.get(entry.vehicleId)?.registration ?? 'Unknown vehicle'}</strong></td><td>{entry.service}</td><td>{entry.odometer.toLocaleString('en-IN')} km</td><td>{currency.format(entry.cost)}</td><td>{entry.notes || '—'}</td></tr>)}
            </tbody></table></div>
          </section>
          <form className="fleet-form-panel" onSubmit={recordService}>
            <h2><Wrench size={17} /> Add service record</h2>
            <label className="fleet-field">Vehicle<select required value={serviceVehicleId} onChange={(event) => setServiceVehicleId(event.target.value)}><option value="">Select a vehicle</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registration} · {vehicle.model}</option>)}</select></label>
            <div className="fleet-form-grid"><label className="fleet-field">Service date<input type="date" required value={serviceDate || today} onChange={(event) => setServiceDate(event.target.value)} /></label><label className="fleet-field">Odometer (km)<input type="number" min="0" required value={serviceOdometer} onChange={(event) => setServiceOdometer(event.target.value)} /></label></div>
            <label className="fleet-field">Service / repair<input required value={serviceType} onChange={(event) => setServiceType(event.target.value)} placeholder="e.g. Brake inspection" /></label>
            <div className="fleet-form-grid"><label className="fleet-field">Cost (₹)<input type="number" min="0" value={serviceCost} onChange={(event) => setServiceCost(event.target.value)} placeholder="0" /></label><label className="fleet-field">Notes<input value={serviceNotes} onChange={(event) => setServiceNotes(event.target.value)} placeholder="Optional detail" /></label></div>
            <button type="submit" className="fleet-primary-button"><Plus size={15} /> Save service log</button>
          </form>
        </div>
      )}

      {activeTab === 'fuel' && (
        <div className="fleet-log-layout">
          <section className="fleet-panel fleet-log-list">
            <header className="fleet-panel-heading"><div><h2>Fuel history</h2><p>Fuel purchases with odometer readings.</p></div><span className="fleet-record-count">{fuels.length} entries</span></header>
            <div className="fleet-table-scroll"><table className="fleet-table fleet-table--logs"><thead><tr><th>Date</th><th>Vehicle</th><th>Odometer</th><th>Fuel (L)</th><th>Cost</th><th>Rate / L</th></tr></thead><tbody>
              {fuels.map((entry) => <tr key={entry.id}><td>{prettyDate(entry.date)}</td><td><strong>{vehicleById.get(entry.vehicleId)?.registration ?? 'Unknown vehicle'}</strong></td><td>{entry.odometer.toLocaleString('en-IN')} km</td><td>{entry.litres.toFixed(1)} L</td><td>{currency.format(entry.amount)}</td><td>{currency.format(entry.amount / entry.litres)}</td></tr>)}
            </tbody></table></div>
          </section>
          <form className="fleet-form-panel" onSubmit={recordFuel}>
            <h2><Fuel size={17} /> Add fuel entry</h2>
            <label className="fleet-field">Vehicle<select required value={fuelVehicleId} onChange={(event) => setFuelVehicleId(event.target.value)}><option value="">Select a vehicle</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registration} · {vehicle.model}</option>)}</select></label>
            <div className="fleet-form-grid"><label className="fleet-field">Fuel date<input type="date" required value={fuelDate || today} onChange={(event) => setFuelDate(event.target.value)} /></label><label className="fleet-field">Odometer (km)<input type="number" min="0" required value={fuelOdometer} onChange={(event) => setFuelOdometer(event.target.value)} /></label></div>
            <div className="fleet-form-grid"><label className="fleet-field">Litres<input type="number" min="0.1" step="0.1" required value={fuelLitres} onChange={(event) => setFuelLitres(event.target.value)} placeholder="0.0" /></label><label className="fleet-field">Total cost (₹)<input type="number" min="1" required value={fuelAmount} onChange={(event) => setFuelAmount(event.target.value)} placeholder="0" /></label></div>
            {Number(fuelLitres) > 0 && Number(fuelAmount) > 0 && <p className="fleet-live-total">Rate: {currency.format(Number(fuelAmount) / Number(fuelLitres))} / litre</p>}
            <button type="submit" className="fleet-primary-button"><Plus size={15} /> Save fuel log</button>
          </form>
        </div>
      )}

      {activeTab === 'fines' && (
        <div className="fleet-fines-layout">
          <section className="fleet-panel">
            <header className="fleet-panel-heading"><div><h2>Traffic fines</h2><p>Attribution uses the assigned lesson and vehicle at the fine’s date and time.</p></div><span className="fleet-review-indicator"><AlertTriangle size={13} />{reviewFines} need review</span></header>
            <div className="fleet-table-scroll"><table className="fleet-table fleet-table--fines"><thead><tr><th>Date & time</th><th>Vehicle</th><th>Reason</th><th>Amount</th><th>Attributed driver</th><th>Lesson match</th><th>Review status</th></tr></thead><tbody>
              {fines.map((fine) => {
                const attribution = fineAttributions.get(fine.id)
                return <tr key={fine.id}>
                  <td><strong>{prettyDate(fine.date)}</strong><small>{fine.time}</small></td>
                  <td><strong>{vehicleById.get(fine.vehicleId)?.registration ?? 'Unknown vehicle'}</strong></td>
                  <td>{fine.reason}</td><td>{currency.format(fine.amount)}</td>
                  <td>{attribution?.driverNames.length ? attribution.driverNames.join(', ') : <span className="fleet-missing-value">Not found</span>}</td>
                  <td>{attribution?.lessonNames.length ? attribution.lessonNames.join(', ') : <span className="fleet-missing-value">No lesson</span>}</td>
                  <td><AttributionBadge state={attribution?.state ?? 'missing'} /></td>
                </tr>
              })}
            </tbody></table></div>
            <div className="fleet-fine-note"><AlertTriangle size={14} /><span>Conflicting or missing assignments are flagged for officer review before assigning responsibility.</span></div>
          </section>
          <form className="fleet-form-panel fleet-fine-form" onSubmit={recordFine}>
            <h2><ClipboardList size={17} /> Add fine</h2>
            <label className="fleet-field">Vehicle<select required value={fineVehicleId} onChange={(event) => setFineVehicleId(event.target.value)}><option value="">Select a vehicle</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registration} · {vehicle.model}</option>)}</select></label>
            <div className="fleet-form-grid"><label className="fleet-field">Fine date<input type="date" required value={fineDate || today} onChange={(event) => setFineDate(event.target.value)} /></label><label className="fleet-field">Time<input type="time" required value={fineTime} onChange={(event) => setFineTime(event.target.value)} /></label></div>
            <label className="fleet-field">Reason<input required value={fineReason} onChange={(event) => setFineReason(event.target.value)} placeholder="e.g. Parking notice" /></label>
            <label className="fleet-field">Fine amount (₹)<input type="number" min="1" required value={fineAmount} onChange={(event) => setFineAmount(event.target.value)} placeholder="0" /></label>
            {fineVehicleId && <FineAttributionPreview fine={{ id: 'preview', vehicleId: fineVehicleId, date: fineDate || today, time: fineTime, amount: Number(fineAmount) || 0, reason: fineReason }} lessons={lessonData} instructors={instructorData} learners={learnerData} />}
            <button type="submit" className="fleet-primary-button"><Plus size={15} /> Save fine</button>
          </form>
        </div>
      )}
    </main>
  )
}

function PaperBadge({ paper, today }: { paper: PaperRecord; today: string }) {
  const remaining = daysUntil(paper.dueDate, today)
  const state = remaining < 0 ? 'expired' : remaining <= 30 ? 'due' : 'valid'
  const label = remaining < 0 ? `Expired ${Math.abs(remaining)}d` : remaining <= 30 ? `Due in ${remaining}d` : 'Valid'
  return <span className={`fleet-paper-badge fleet-paper-badge--${state}`} title={`${paper.kind} due ${prettyDate(paper.dueDate)}`}><i />{label}<small>{prettyDate(paper.dueDate)}</small></span>
}

function AttributionBadge({ state }: { state: FineAttribution['state'] }) {
  const labels = { attributed: 'Attributed', conflict: 'Conflict · review', missing: 'Missing · review' }
  return <span className={`fleet-attribution-badge fleet-attribution-badge--${state}`}>{state !== 'attributed' && <AlertTriangle size={12} />}{state === 'attributed' && <Check size={12} />}{labels[state]}</span>
}

function FineAttributionPreview({ fine, lessons, instructors, learners }: { fine: FineRecord; lessons: MockLesson[]; instructors: MockInstructor[]; learners: MockLearner[] }) {
  const attribution = resolveAttribution(fine, lessons, instructors, learners)
  return <div className={`fleet-attribution-preview fleet-attribution-preview--${attribution.state}`}>
    {attribution.state === 'attributed' ? <Check size={14} /> : <AlertTriangle size={14} />}
    <span>{attribution.state === 'attributed'
      ? `Lesson match: ${attribution.driverNames.join(', ')}`
      : attribution.state === 'conflict'
        ? `Conflicting assignments: ${attribution.driverNames.join(', ')}`
        : 'No lesson matches this vehicle at the selected time; will be flagged for review.'}</span>
  </div>
}
