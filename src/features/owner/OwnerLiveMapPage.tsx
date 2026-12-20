import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronRight,
  Clock3,
  Gauge,
  MapPin,
  Navigation,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react'
import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'
import { api } from '@/lib/api'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import type { MockInstructor, MockLearner, MockLesson, MockVehicle } from '@/mocks/types'
import 'leaflet/dist/leaflet.css'
import '@/styles/owner-live-map.css'
import '@/styles/owner-workspace.css'

type VehicleState = 'ON_LESSON' | 'IDLE' | 'AT_RTO' | 'BREAKDOWN'
type ImpactStage = 'STAGE_1' | 'STAGE_2' | 'CONFIRMED'
type BreakdownAction = 'OPEN' | 'DISPATCHED' | 'RESOLVED'
type LiveVehicle = {
  vehicle: MockVehicle
  state: VehicleState
  driver: string
  learner: string
  kmToday: number
  avgSpeed: number
  position: [number, number]
}

const puneCenter: LatLngExpression = [18.5204, 73.8567]
const locations: [number, number][] = [
  [18.5074, 73.8077], [18.5308, 73.8446], [18.5612, 73.9145], [18.4575, 73.8677],
  [18.5481, 73.8936], [18.5164, 73.9322], [18.4918, 73.8632], [18.5692, 73.7797],
  [18.5037, 73.9264], [18.5341, 73.7993], [18.4762, 73.8901], [18.5452, 73.8548],
  [18.4827, 73.8368], [18.5194, 73.7791], [18.5598, 73.8354], [18.4954, 73.9097],
  [18.5358, 73.8726], [18.4688, 73.8323],
]
const vehicleStates: VehicleState[] = [
  'ON_LESSON', 'ON_LESSON', 'ON_LESSON', 'ON_LESSON', 'ON_LESSON', 'ON_LESSON', 'ON_LESSON', 'ON_LESSON',
  'IDLE', 'IDLE', 'IDLE', 'IDLE', 'IDLE', 'IDLE',
  'AT_RTO', 'AT_RTO',
  'BREAKDOWN', 'BREAKDOWN',
]
const stateLabels: Record<VehicleState, string> = {
  ON_LESSON: 'On lesson',
  IDLE: 'Idle',
  AT_RTO: 'At RTO',
  BREAKDOWN: 'Breakdown',
}
const stateColors: Record<VehicleState, string> = {
  ON_LESSON: '#2f8b61',
  IDLE: '#4785a5',
  AT_RTO: '#9a6db0',
  BREAKDOWN: '#d15c4f',
}

function localTime(date = new Date()) {
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
}

function buildLiveVehicles(
  vehicles: MockVehicle[],
  lessons: MockLesson[],
  instructors: MockInstructor[],
  learners: MockLearner[],
  movementTick: number,
): LiveVehicle[] {
  return vehicles.map((vehicle, index) => {
    const state = vehicleStates[index % vehicleStates.length]
    const assignedLesson = lessons.find((lesson) => lesson.vehicleId === vehicle.id
      && (lesson.status === 'BOOKED' || lesson.status === 'IN_PROGRESS'))
    const instructor = instructors.find((item) => item.id === assignedLesson?.instructorId)
      ?? instructors[index % Math.max(instructors.length, 1)]
    const learner = learners.find((item) => item.id === assignedLesson?.learnerId)
      ?? learners[(index + 10) % Math.max(learners.length, 1)]
    const [baseLat, baseLng] = locations[index % locations.length]
    const angle = index * 1.71 + movementTick * 0.44
    const radius = state === 'ON_LESSON' ? 0.0038 : 0.0007
    return {
      vehicle,
      state,
      driver: state === 'IDLE' ? '—' : instructor?.name ?? 'Unassigned',
      learner: state === 'ON_LESSON' || state === 'BREAKDOWN' ? learner?.name ?? 'No learner assigned' : '—',
      kmToday: state === 'IDLE' ? 0 : 14 + (index * 7) % 93,
      avgSpeed: state === 'IDLE' || state === 'AT_RTO' ? 0 : 19 + (index * 5) % 29,
      position: [
        baseLat + Math.cos(angle) * radius,
        baseLng + Math.sin(angle) * radius,
      ],
    }
  })
}

export default function OwnerLiveMapPage() {
  const vehiclesQuery = useQuery({ queryKey: ['owner-live-map-vehicles'], queryFn: api.getVehicles, staleTime: 30_000 })
  const lessonsQuery = useQuery({ queryKey: ['owner-live-map-lessons'], queryFn: api.getCurrentWeekLessons, staleTime: 30_000 })
  const instructorsQuery = useQuery({ queryKey: ['owner-live-map-instructors'], queryFn: api.getInstructors, staleTime: 30_000 })
  const learnersQuery = useQuery({ queryKey: ['owner-live-map-learners'], queryFn: api.getLearners, staleTime: 30_000 })
  const lessonsWithStatus = useLessonsWithStatus(lessonsQuery.data)
  const [movementTick, setMovementTick] = useState(0)
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null)
  const [alertsOpen, setAlertsOpen] = useState(true)
  const [impactStage, setImpactStage] = useState<ImpactStage>('STAGE_1')
  const [breakdownActions, setBreakdownActions] = useState<Record<string, BreakdownAction>>({})
  const [updatedAt, setUpdatedAt] = useState(() => localTime())

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMovementTick((tick) => tick + 1)
      setUpdatedAt(localTime())
    }, 10_000)
    return () => window.clearInterval(timer)
  }, [])

  const vehiclesData = vehiclesQuery.data
  const lessonsData = lessonsWithStatus
  const instructorsData = instructorsQuery.data
  const learnersData = learnersQuery.data
  const liveVehicles = useMemo(() => {
    if (!vehiclesData || !lessonsData || !instructorsData || !learnersData) return []
    return buildLiveVehicles(vehiclesData, lessonsData, instructorsData, learnersData, movementTick)
  }, [instructorsData, learnersData, lessonsData, movementTick, vehiclesData])
  const selectedVehicle = liveVehicles.find((item) => item.vehicle.id === selectedVehicleId)
  const breakdownVehicles = liveVehicles.filter((item) => item.state === 'BREAKDOWN')
  const stateCounts = useMemo(() => ({
    ON_LESSON: liveVehicles.filter((item) => item.state === 'ON_LESSON').length,
    IDLE: liveVehicles.filter((item) => item.state === 'IDLE').length,
    AT_RTO: liveVehicles.filter((item) => item.state === 'AT_RTO').length,
    BREAKDOWN: liveVehicles.filter((item) => item.state === 'BREAKDOWN').length,
  }), [liveVehicles])
  const queryError = vehiclesQuery.error ?? lessonsQuery.error ?? instructorsQuery.error ?? learnersQuery.error

  const isPending = vehiclesQuery.isPending || lessonsQuery.isPending || instructorsQuery.isPending || learnersQuery.isPending
  const isError = vehiclesQuery.isError || lessonsQuery.isError || instructorsQuery.isError || learnersQuery.isError
    || !vehiclesData || !lessonsData || !instructorsData || !learnersData
  const pageState = (isPending || isError) && <PageQueryState
    className="owner-live-map-page"
    error={isError ? queryError ?? new Error('Live map data is unavailable.') : undefined}
    errorTitle="Could not load live map data"
    isPending={isPending}
    loadingLabel="Loading simulated fleet locations"
    onRetry={() => { void Promise.all([vehiclesQuery.refetch(), lessonsQuery.refetch(), instructorsQuery.refetch(), learnersQuery.refetch()]) }}
  />
  if (pageState) return pageState
  if (!liveVehicles.length) return <main className="owner-live-map-page"><EmptyState description="No vehicles currently have a location to display." title="No vehicle locations" /></main>

  function updateBreakdown(vehicleId: string, action: BreakdownAction) {
    setBreakdownActions((current) => ({ ...current, [vehicleId]: action }))
  }

  return (
    <main className="owner-live-map-page">
      <header className="live-map-heading">
        <div><p className="live-map-eyebrow">OWNER WORKSPACE / FLEET</p><h1>Live map</h1><p>Simulated vehicle positions across Pune.</p></div>
        <div className="live-map-heading-meta"><span className="live-map-status-dot" />{liveVehicles.length} vehicles<span className="live-map-meta-divider">·</span><span>Updated {updatedAt}</span></div>
      </header>

      <section className={`live-map-workspace${alertsOpen ? '' : ' alerts-closed'}`}>
        <div className="live-map-canvas">
          <span className="live-map-simulation-label">Simulated data</span>
          <div className="live-map-counts" aria-label="Vehicle status counts">
            {(Object.keys(stateLabels) as VehicleState[]).map((state) => (
              <span key={state}><i style={{ backgroundColor: stateColors[state] }} />{stateLabels[state]} <strong>{stateCounts[state]}</strong></span>
            ))}
          </div>
          <button type="button" className="live-map-alert-toggle" aria-expanded={alertsOpen} onClick={() => setAlertsOpen((open) => !open)}>
            <Bell size={15} /><span>Alerts</span><b>{breakdownVehicles.length + 1}</b>
          </button>
          <MapContainer className="owner-live-leaflet" center={puneCenter} zoom={12} scrollWheelZoom>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {liveVehicles.map((item) => (
              <CircleMarker
                key={item.vehicle.id}
                center={item.position}
                pathOptions={{
                  color: '#ffffff',
                  fillColor: stateColors[item.state],
                  fillOpacity: 0.95,
                  weight: selectedVehicleId === item.vehicle.id ? 4 : 2,
                }}
                radius={selectedVehicleId === item.vehicle.id ? 10 : 8}
                eventHandlers={{ click: () => setSelectedVehicleId(item.vehicle.id) }}
              >
                <Tooltip direction="top" offset={[0, -8]}>{item.vehicle.registration} · {stateLabels[item.state]}</Tooltip>
              </CircleMarker>
            ))}
          </MapContainer>
          {selectedVehicle && <VehicleDetailPanel liveVehicle={selectedVehicle} onClose={() => setSelectedVehicleId(null)} />}
          <div className="live-map-scale"><MapPin size={13} /> Pune, Maharashtra</div>
        </div>

        {alertsOpen && (
          <aside className="live-map-alerts" aria-label="Fleet alerts">
            <header className="live-map-alerts-header">
              <div><div><h2>Fleet and alerts</h2><p>{liveVehicles.length} vehicles · {breakdownVehicles.length + 1} alerts</p></div></div>
              <button type="button" aria-label="Close alerts drawer" onClick={() => setAlertsOpen(false)}><X size={17} /></button>
            </header>
            <section className="live-map-vehicle-list" aria-label="Vehicle list">
              <h3>Vehicles</h3>
              <div>
                {liveVehicles.map((item) => (
                  <button
                    className={`live-map-vehicle-list-item${selectedVehicleId === item.vehicle.id ? ' is-selected' : ''}`}
                    type="button"
                    key={item.vehicle.id}
                    aria-pressed={selectedVehicleId === item.vehicle.id}
                    onClick={() => setSelectedVehicleId(item.vehicle.id)}
                  >
                    <i style={{ backgroundColor: stateColors[item.state] }} />
                    <span><strong>{item.vehicle.registration}</strong><small>{item.vehicle.model}</small></span>
                    <em>{stateLabels[item.state]}</em>
                  </button>
                ))}
              </div>
            </section>
            <div className="live-map-alerts-subheading"><h3>Alerts</h3><span>{breakdownVehicles.length + 1}</span></div>
            <div className="live-map-alert-list">
              <article className={`live-map-alert-card live-map-alert-card--impact live-map-impact--${impactStage.toLowerCase()}`}>
                <div className="live-map-alert-card-heading"><span><ShieldAlert size={16} /></span><b>Impact Alert</b><time><Clock3 size={11} /> 8 min ago</time></div>
                <p className="live-map-alert-vehicle"><strong>Vehicle</strong>Not linked</p>
                <p className="live-map-alert-description">Possible hard impact reported near Baner Road.</p>
                <div className="live-map-impact-stages">
                  <div className={impactStage !== 'STAGE_1' ? 'is-complete' : 'is-current'}><i>{impactStage === 'STAGE_1' ? '1' : <Check size={10} />}</i><span>Owner / officer alerted</span></div>
                  <div className={impactStage === 'STAGE_2' ? 'is-current' : impactStage === 'CONFIRMED' ? 'is-complete' : ''}><i>{impactStage === 'CONFIRMED' ? <Check size={10} /> : '2'}</i><span>Instructor confirmation</span></div>
                </div>
                {impactStage === 'STAGE_1' && <p className="live-map-impact-copy">Stage 1 complete. Family has not been notified.</p>}
                {impactStage === 'STAGE_2' && <p className="live-map-impact-copy">Waiting for instructor confirmation before any family notification.</p>}
                {impactStage === 'CONFIRMED' && <p className="live-map-impact-copy">Instructor confirmation received. Family notification remains a separate manual action.</p>}
                {impactStage !== 'CONFIRMED' && <button className="live-map-alert-action" type="button" onClick={() => setImpactStage(impactStage === 'STAGE_1' ? 'STAGE_2' : 'CONFIRMED')}>
                  {impactStage === 'STAGE_1' ? 'Request instructor confirmation' : 'Record instructor confirmation'}<ChevronRight size={14} />
                </button>}
                {impactStage === 'CONFIRMED' && <span className="live-map-alert-complete"><Check size={13} /> Instructor confirmation recorded</span>}
              </article>

              {breakdownVehicles.map((item, index) => {
                const action = breakdownActions[item.vehicle.id] ?? 'OPEN'
                return (
                  <article className={`live-map-alert-card live-map-alert-card--breakdown live-map-breakdown--${action.toLowerCase()}`} key={item.vehicle.id}>
                    <div className="live-map-alert-card-heading"><span><AlertTriangle size={16} /></span><b>Breakdown SOS</b><time><Clock3 size={11} /> {index ? '21 min ago' : '4 min ago'}</time></div>
                    <p className="live-map-alert-vehicle"><strong>Vehicle</strong>{item.vehicle.registration} · {item.vehicle.model}</p>
                    <p className="live-map-alert-description">Breakdown reported in {item.vehicle.area}.</p>
                    <div className="live-map-sos-details"><span><strong>Driver</strong>{item.driver}</span><span><strong>Learner</strong>{item.learner}</span></div>
                    <div className={`live-map-sos-status live-map-sos-status--${action.toLowerCase()}`}>
                      {action === 'OPEN' ? 'Needs roadside assistance' : action === 'DISPATCHED' ? 'Roadside assistance dispatched' : 'Resolved'}
                    </div>
                    {action === 'OPEN' && <button className="live-map-alert-action live-map-alert-action--sos" type="button" onClick={() => updateBreakdown(item.vehicle.id, 'DISPATCHED')}><Truck size={14} /> Dispatch roadside assistance</button>}
                    {action === 'DISPATCHED' && <button className="live-map-alert-action live-map-alert-action--sos" type="button" onClick={() => updateBreakdown(item.vehicle.id, 'RESOLVED')}><Check size={14} /> Mark resolved</button>}
                    {action === 'RESOLVED' && <span className="live-map-alert-complete"><Check size={13} /> SOS closed</span>}
                  </article>
                )
              })}
            </div>
          </aside>
        )}
      </section>
    </main>
  )
}

function VehicleDetailPanel({ liveVehicle, onClose }: { liveVehicle: LiveVehicle; onClose: () => void }) {
  return (
    <section className="live-map-vehicle-panel" aria-label={`${liveVehicle.vehicle.registration} details`}>
      <header><span className={`live-map-vehicle-symbol live-map-vehicle-symbol--${liveVehicle.state.toLowerCase()}`}><Navigation size={16} /></span><button type="button" aria-label="Close vehicle details" onClick={onClose}><X size={16} /></button></header>
      <div className="live-map-vehicle-title"><div><p>{liveVehicle.vehicle.registration}</p><h2>{liveVehicle.vehicle.model}</h2></div><span className={`live-map-state-pill live-map-state-pill--${liveVehicle.state.toLowerCase()}`}><i />{stateLabels[liveVehicle.state]}</span></div>
      <div className="live-map-detail-pair"><span>Driver</span><strong>{liveVehicle.driver}</strong></div>
      <div className="live-map-detail-pair"><span>Learner</span><strong>{liveVehicle.learner}</strong></div>
      <div className="live-map-telemetry">
        <div><Gauge size={14} /><strong>{liveVehicle.kmToday} km</strong><small>Today</small></div>
        <div><Navigation size={14} /><strong>{liveVehicle.avgSpeed} km/h</strong><small>Avg speed</small></div>
      </div>
      <p className="live-map-vehicle-updated"><Clock3 size={11} />Simulated position · just updated</p>
    </section>
  )
}
