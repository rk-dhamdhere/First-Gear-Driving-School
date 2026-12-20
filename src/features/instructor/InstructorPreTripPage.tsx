import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock3,
  CircleDot,
  ClipboardCheck,
  FileText,
  Footprints,
  Fuel,
  Lightbulb,
  ShieldCheck,
  Siren,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { addDays, prettyDate, prettyDateTime, schoolDate } from '@/lib/time'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageQueryState } from '@/components/shared/PageQueryState'
import type { FleetVehicle } from '@/types/domain'
import '@/styles/instructor-pretrip.css'

type CheckId = 'tyres' | 'brakes' | 'lights' | 'fuel' | 'pedals' | 'documents'

const checklistItems: { id: CheckId; title: string; detail: string; icon: typeof CircleDot }[] = [
  { id: 'tyres', title: 'Tyres', detail: 'Pressure, tread, and visible damage', icon: CircleDot },
  { id: 'brakes', title: 'Brakes', detail: 'Brake pedal and handbrake respond', icon: ShieldCheck },
  { id: 'lights', title: 'Lights', detail: 'Headlights, indicators, and brake lights', icon: Lightbulb },
  { id: 'fuel', title: 'Fuel', detail: 'Enough fuel for the planned lessons', icon: Fuel },
  { id: 'pedals', title: 'Dual-control pedals', detail: 'Instructor pedals move and engage correctly', icon: Footprints },
  { id: 'documents', title: 'Documents', detail: 'RC, insurance, and PUC are in the car', icon: FileText },
]

const breakdownReasons = [
  { id: 'vehicle-fault', label: 'Vehicle fault', detail: 'Engine, controls, or warning light' },
  { id: 'tyre', label: 'Tyre issue', detail: 'Flat tyre or unsafe tyre damage' },
  { id: 'collision', label: 'Collision or safety concern', detail: 'Stop safely and contact the office' },
  { id: 'other', label: 'Other', detail: 'Another issue has stopped the lesson' },
]

export default function InstructorPreTripPage() {
  const today = schoolDate()
  const query = useQuery({
    queryKey: ['instructor-pretrip', today],
    queryFn: async () => {
      const [bookings, vehicles, breakdowns] = await Promise.all([api.getBookings(today, addDays(today, 6)), api.getFleet(), api.getBreakdowns()])
      const now = Date.now()
      const next = bookings.filter((item) => item.vehicleId && Date.parse(item.endAt) > now).sort((left, right) => left.startAt.localeCompare(right.startAt))[0]
      return { vehicles, breakdowns: breakdowns.filter((item) => !item.resolved_at), next, vehicle: vehicles.find((item) => item.id === next?.vehicleId) }
    },
    refetchInterval: 30_000,
  })
  const [checked, setChecked] = useState<CheckId[]>([])
  const [finished, setFinished] = useState(false)
  const [sosOpen, setSosOpen] = useState(false)

  if (!query.data) return <PageQueryState
    className="instructor-pretrip-page"
    error={query.error}
    errorTitle="Could not load vehicle data"
    isPending={query.isPending}
    loadingLabel="Loading your vehicle"
    onRetry={() => { void query.refetch() }}
  />
  const { vehicle, vehicles, next, breakdowns } = query.data
  if (!vehicle || !next) return <main className="instructor-pretrip-page"><EmptyState description="You have no booking with a vehicle in the next seven days." title="No vehicle to check" /></main>

  return (
    <main className="instructor-pretrip-page">
      <header className="instructor-pretrip-heading">
        <div><p className="instructor-pretrip-eyebrow">VEHICLE SAFETY</p><h1>Pre-trip check</h1><p>{prettyDate(today, { weekday: 'long', day: 'numeric', month: 'short' })} · 30-second walk-around</p></div>
        <span className="instructor-pretrip-time"><ClipboardCheck size={14} />30 sec</span>
      </header>

      <section className="instructor-pretrip-vehicle" aria-label="Next training vehicle">
        <span className="instructor-pretrip-car-icon"><span>{vehicle.type === 'CAR' ? 'CAR' : '2W'}</span></span>
        <div><small>YOUR NEXT VEHICLE · {prettyDateTime(next.startAt)}</small><strong>{vehicle.model}</strong><span>{vehicle.registration} · {vehicle.name}</span></div>
        <span className="instructor-pretrip-status"><i />{vehicle.status === 'ACTIVE' ? 'Active' : 'In maintenance'}</span>
      </section>

      {breakdowns.map((item) => <section className="instructor-sos-status-card" key={item.id} role="status">
        <span className="instructor-sos-status-dot" />
        <div><strong>Breakdown reported: {vehicles.find((car) => car.id === item.vehicle_id)?.registration}</strong><small>{item.replacement_vehicle_id ? `Replacement: ${vehicles.find((car) => car.id === item.replacement_vehicle_id)?.registration}` : 'The office has been alerted. Your bookings show a new vehicle once they assign one.'}</small></div>
      </section>)}

      {finished ? <section className="instructor-pretrip-success" role="status">
        <span className="instructor-pretrip-success-icon"><CheckCircle2 size={26} /></span>
        <p className="instructor-pretrip-eyebrow">CHECK COMPLETE</p>
        <h2>You&apos;re ready to drive</h2>
        <p>All six safety checks are done for {vehicle.registration}. This is a reminder for you only: it is not saved or sent to the office.</p>
        <button type="button" onClick={() => { setFinished(false); setChecked([]) }}>Run check again</button>
      </section> : <>
        <section className="instructor-pretrip-checks" aria-labelledby="pretrip-checklist-title">
          <header><div><h2 id="pretrip-checklist-title">Walk-around checklist</h2><p>A reminder for you. It is not saved or sent to the office.</p></div><span className="instructor-pretrip-progress">{checked.length}/{checklistItems.length}</span></header>
          <div className="instructor-pretrip-list">{checklistItems.map((item) => {
            const Icon = item.icon
            const isChecked = checked.includes(item.id)
            return <button type="button" role="checkbox" aria-checked={isChecked} className={`instructor-pretrip-check-row${isChecked ? ' is-checked' : ''}`} key={item.id} onClick={() => setChecked(isChecked ? checked.filter((id) => id !== item.id) : [...checked, item.id])}>
              <span className="instructor-pretrip-item-icon"><Icon size={19} /></span>
              <span className="instructor-pretrip-item-copy"><strong>{item.title}</strong><small>{item.detail}</small></span>
              <span className="instructor-pretrip-checkbox">{isChecked && <Check size={15} />}</span>
            </button>
          })}</div>
        </section>
        <button className="instructor-pretrip-submit" type="button" disabled={checked.length < checklistItems.length} onClick={() => setFinished(true)}><Check size={17} />Finish pre-trip check</button>
      </>}

      <button type="button" className="instructor-breakdown-fab" onClick={() => setSosOpen(true)}>
        <span className="instructor-breakdown-fab-icon"><Siren size={19} /></span><span>Breakdown SOS</span>
      </button>
      {sosOpen && <BreakdownSheet vehicle={vehicle} onClose={() => setSosOpen(false)} />}
    </main>
  )
}

function BreakdownSheet({ vehicle, onClose }: { vehicle: FleetVehicle; onClose: () => void }) {
  const [reasonId, setReasonId] = useState('')
  const [location, setLocation] = useState('')
  const report = useMutation({
    mutationFn: () => api.reportBreakdown({
      vehicle_id: vehicle.id, description: breakdownReasons.find((item) => item.id === reasonId)?.label ?? 'Breakdown', location: location.trim() || null,
    }),
  })

  return <div className="instructor-sos-backdrop" onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
    <section className="instructor-sos-sheet" role="dialog" aria-modal="true" aria-labelledby="instructor-sos-title">
      <header className="instructor-sos-header">
        <span className="instructor-sos-brand"><Siren size={19} />FIRSTGEAR ASSIST</span>
        <button type="button" aria-label="Close Breakdown SOS" autoFocus onClick={onClose}><X size={19} /></button>
      </header>
      {report.isSuccess ? <div className="instructor-sos-status">
        <span className="instructor-sos-wait-icon"><Clock3 size={25} /></span>
        <p className="instructor-pretrip-eyebrow">SOS SENT</p>
        <h1 id="instructor-sos-title">The office has been alerted</h1>
        <p>Keep everyone in a safe place. If the office moves your lessons to another vehicle, your schedule shows it.</p>
        <button type="button" className="instructor-sos-done" onClick={onClose}>Done</button>
      </div> : <form className="instructor-sos-content" onSubmit={(event) => { event.preventDefault(); report.mutate() }}>
        <span className="instructor-sos-alert-icon"><AlertTriangle size={25} /></span>
        <p className="instructor-pretrip-eyebrow">BREAKDOWN SOS</p>
        <h1 id="instructor-sos-title">Report a breakdown</h1>
        <p className="instructor-sos-intro">Choose the issue and alert the office. If anyone is in immediate danger, call local emergency services first.</p>
        <fieldset className="instructor-sos-reasons">
          <legend>What happened?</legend>
          {breakdownReasons.map((reason) => <label className={`instructor-sos-reason${reasonId === reason.id ? ' is-selected' : ''}`} key={reason.id}>
            <input type="radio" name="breakdown-reason" value={reason.id} checked={reasonId === reason.id} onChange={() => setReasonId(reason.id)} />
            <span><strong>{reason.label}</strong><small>{reason.detail}</small></span>
            <i />
          </label>)}
        </fieldset>
        <label className="instructor-note-field">Where are you?<input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={500} placeholder="Road or landmark" /></label>
        {report.error && <p role="alert">{report.error.message}</p>}
        <button type="submit" className="instructor-sos-send" disabled={!reasonId || report.isPending}><Siren size={17} />Send Breakdown SOS</button>
        <p className="instructor-sos-safety-note">Vehicle: {vehicle.model} · {vehicle.registration}</p>
      </form>}
    </section>
  </div>
}
