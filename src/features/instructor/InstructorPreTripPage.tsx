import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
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
import { EmptyState } from '@/components/shared/EmptyState'
import { PageQueryState } from '@/components/shared/PageQueryState'
import type { MockVehicle } from '@/mocks/types'
import '@/styles/instructor-pretrip.css'

type CheckId = 'tyres' | 'brakes' | 'lights' | 'fuel' | 'pedals' | 'documents'
type SosStage = 'idle' | 'confirm' | 'waiting' | 'confirmed'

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

const emptyVehicles: MockVehicle[] = []

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function prettyDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })
    .format(new Date(`${date}T12:00:00`))
}

function vehicleLabel(vehicle: MockVehicle) {
  return `${vehicle.model} · ${vehicle.registration}`
}

export default function InstructorPreTripPage() {
  const vehiclesQuery = useQuery({ queryKey: ['instructor-pretrip-vehicles'], queryFn: api.getVehicles, staleTime: 30_000 })
  const todayQuery = useQuery({ queryKey: ['instructor-pretrip-date'], queryFn: api.getToday, staleTime: 30_000 })
  const [checks, setChecks] = useState<Record<CheckId, boolean>>({
    tyres: false,
    brakes: false,
    lights: false,
    fuel: false,
    pedals: false,
    documents: false,
  })
  const [submitted, setSubmitted] = useState(false)
  const [submittedTime, setSubmittedTime] = useState('')
  const [sosStage, setSosStage] = useState<SosStage>('idle')
  const [sosOpen, setSosOpen] = useState(false)
  const [sosReason, setSosReason] = useState('')

  const vehicles = vehiclesQuery.data ?? emptyVehicles
  const today = todayQuery.data ?? localDate()
  const vehicle = vehicles.find((item) => item.type === 'CAR' && item.status === 'AVAILABLE')
    ?? vehicles.find((item) => item.type === 'CAR')
  const replacement = vehicles.find((item) => item.type === vehicle?.type && item.id !== vehicle?.id && item.status === 'AVAILABLE')
    ?? vehicles.find((item) => item.type === vehicle?.type && item.id !== vehicle?.id)
  const completedChecks = useMemo(() => Object.values(checks).filter(Boolean).length, [checks])
  const allChecksComplete = completedChecks === checklistItems.length

  useEffect(() => {
    if (!sosOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && sosStage === 'confirm') setSosOpen(false)
      else if (event.key === 'Escape' && sosStage !== 'confirm') setSosOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [sosOpen, sosStage])

  const queryError = vehiclesQuery.error ?? todayQuery.error
  const missingData = !vehiclesQuery.data || !todayQuery.data
  const pageState = (vehiclesQuery.isPending || todayQuery.isPending || vehiclesQuery.isError || todayQuery.isError || missingData) && <PageQueryState
    className="instructor-pretrip-page"
    error={vehiclesQuery.isError || todayQuery.isError || missingData ? queryError ?? new Error('Vehicle data is unavailable.') : undefined}
    errorTitle="Could not load vehicle data"
    isPending={vehiclesQuery.isPending || todayQuery.isPending}
    loadingLabel="Loading your vehicle"
    onRetry={() => { void Promise.all([vehiclesQuery.refetch(), todayQuery.refetch()]) }}
  />
  if (pageState) return pageState
  if (!vehicle) return <main className="instructor-pretrip-page"><EmptyState description="No training car is available for the pre-trip check." title="No vehicle available" /></main>

  function toggleCheck(id: CheckId) {
    setChecks((current) => ({ ...current, [id]: !current[id] }))
  }

  function submitChecklist() {
    if (!allChecksComplete) return
    setSubmittedTime(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(new Date()))
    setSubmitted(true)
  }

  function openSos() {
    setSosOpen(true)
    if (sosStage === 'idle') {
      setSosStage('confirm')
      setSosReason('')
    }
  }

  function sendSos() {
    if (!sosReason) return
    setSosStage('waiting')
  }

  function confirmReplacement() {
    setSosStage('confirmed')
  }

  return (
    <main className="instructor-pretrip-page">
      <header className="instructor-pretrip-heading">
        <div><p className="instructor-pretrip-eyebrow">VEHICLE SAFETY</p><h1>Pre-trip check</h1><p>{prettyDate(today)} · 30-second walk-around</p></div>
        <span className="instructor-pretrip-time"><ClipboardCheck size={14} />30 sec</span>
      </header>

      <section className="instructor-pretrip-vehicle" aria-label="Assigned training car">
        <span className="instructor-pretrip-car-icon"><span>CAR</span></span>
        <div><small>YOUR TRAINING CAR</small><strong>{vehicle.model}</strong><span>{vehicle.registration} · {vehicle.area}</span></div>
        <span className="instructor-pretrip-status"><i />Ready</span>
      </section>

      {submitted ? <section className="instructor-pretrip-success" role="status">
        <span className="instructor-pretrip-success-icon"><CheckCircle2 size={26} /></span>
        <p className="instructor-pretrip-eyebrow">CHECK COMPLETE</p>
        <h2>You're ready to drive</h2>
        <p>All six safety checks are confirmed for {vehicle.registration}.</p>
        <div className="instructor-pretrip-success-meta"><Check size={13} />Submitted {submittedTime} · {prettyDate(today)}</div>
        <button type="button" onClick={() => { setSubmitted(false); setSubmittedTime(''); setChecks({ tyres: false, brakes: false, lights: false, fuel: false, pedals: false, documents: false }) }}>Run check again</button>
      </section> : <>
        <section className="instructor-pretrip-checks" aria-labelledby="pretrip-checklist-title">
          <header><div><h2 id="pretrip-checklist-title">Walk-around checklist</h2><p>Tap each item after checking it.</p></div><span className="instructor-pretrip-progress">{completedChecks}/{checklistItems.length}</span></header>
          <div className="instructor-pretrip-list">{checklistItems.map((item) => {
            const Icon = item.icon
            const checked = checks[item.id]
            return <button type="button" role="checkbox" aria-checked={checked} className={`instructor-pretrip-check-row${checked ? ' is-checked' : ''}`} key={item.id} onClick={() => toggleCheck(item.id)}>
              <span className="instructor-pretrip-item-icon"><Icon size={19} /></span>
              <span className="instructor-pretrip-item-copy"><strong>{item.title}</strong><small>{item.detail}</small></span>
              <span className="instructor-pretrip-checkbox">{checked && <Check size={15} />}</span>
            </button>
          })}</div>
        </section>

        <button className="instructor-pretrip-submit" type="button" disabled={!allChecksComplete} onClick={submitChecklist}>
          <Check size={17} />Submit pre-trip check
        </button>
        {!allChecksComplete && <p className="instructor-pretrip-submit-hint">Complete all {checklistItems.length} checks to submit.</p>}
      </>}

      <button type="button" className="instructor-breakdown-fab" onClick={openSos}>
        <span className="instructor-breakdown-fab-icon"><Siren size={19} /></span><span>Breakdown SOS</span>
      </button>

      {sosOpen && <div className="instructor-sos-backdrop">
        <section className="instructor-sos-sheet" role="dialog" aria-modal="true" aria-labelledby="instructor-sos-title">
          <header className="instructor-sos-header">
            <span className="instructor-sos-brand"><Siren size={19} />FIRSTGEAR ASSIST</span>
            <button type="button" aria-label="Close Breakdown SOS" onClick={() => setSosOpen(false)}><X size={19} /></button>
          </header>
          {sosStage === 'confirm' && <div className="instructor-sos-content">
            <span className="instructor-sos-alert-icon"><AlertTriangle size={25} /></span>
            <p className="instructor-pretrip-eyebrow">BREAKDOWN SOS</p>
            <h1 id="instructor-sos-title">Need a replacement car?</h1>
            <p className="instructor-sos-intro">Choose the issue and send one alert to the office. If anyone is in immediate danger, call local emergency services first.</p>
            <fieldset className="instructor-sos-reasons">
              <legend>What happened?</legend>
              {breakdownReasons.map((reason) => <label className={`instructor-sos-reason${sosReason === reason.id ? ' is-selected' : ''}`} key={reason.id}>
                <input type="radio" name="breakdown-reason" value={reason.id} checked={sosReason === reason.id} onChange={() => setSosReason(reason.id)} />
                <span><strong>{reason.label}</strong><small>{reason.detail}</small></span>
                <i />
              </label>)}
            </fieldset>
            <button type="button" className="instructor-sos-send" disabled={!sosReason} onClick={sendSos}><Siren size={17} />Send Breakdown SOS</button>
            <p className="instructor-sos-safety-note">Vehicle: {vehicleLabel(vehicle)}</p>
          </div>}

          {sosStage === 'waiting' && <div className="instructor-sos-status">
            <span className="instructor-sos-wait-icon"><Clock3 size={25} /></span>
            <p className="instructor-pretrip-eyebrow">SOS SENT · {breakdownReasons.find((reason) => reason.id === sosReason)?.label.toUpperCase()}</p>
            <h1 id="instructor-sos-title">Office notified – awaiting replacement car</h1>
            <p>The office has your location and vehicle details. Keep everyone in a safe place while the team arranges support.</p>
            <div className="instructor-sos-status-card"><span className="instructor-sos-status-dot" /><div><strong>Request sent to office</strong><small>Waiting for replacement assignment</small></div></div>
            <button type="button" className="instructor-sos-confirm-car" disabled={!replacement} onClick={confirmReplacement}>Confirm replacement car <span>Demo response</span></button>
          </div>}

          {sosStage === 'confirmed' && <div className="instructor-sos-status instructor-sos-confirmed">
            <span className="instructor-sos-confirmed-icon"><CheckCircle2 size={29} /></span>
            <p className="instructor-pretrip-eyebrow">REPLACEMENT CONFIRMED</p>
            <h1 id="instructor-sos-title">Your replacement car is ready</h1>
            <p>The office has assigned a replacement vehicle for the rest of your shift.</p>
            {replacement ? <div className="instructor-replacement-card">
              <span className="instructor-replacement-car-icon">CAR</span>
              <div><small>REPLACEMENT VEHICLE</small><strong>{replacement.model}</strong><span>{replacement.registration} · {replacement.area}</span></div>
              <CheckCircle2 size={18} />
            </div> : <div className="instructor-replacement-card"><div><strong>Office will contact you</strong><span>No replacement vehicle is available in this demo fleet.</span></div></div>}
            <button type="button" className="instructor-sos-done" onClick={() => { setSosOpen(false); setSosStage('idle'); setSosReason('') }}>Done</button>
          </div>}
        </section>
      </div>}
    </main>
  )
}
