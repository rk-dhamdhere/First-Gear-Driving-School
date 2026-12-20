import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AlertTriangle, Bell, Check, Clock3, Gauge, MapPin, Navigation, ShieldAlert, X } from 'lucide-react'
import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { api, isLesson } from '@/lib/api'
import { prettyDateTime, prettyTime, schoolDate, schoolTime } from '@/lib/time'
import { useSocket } from '@/lib/useSocket'
import type { Booking, FleetVehicle } from '@/types/domain'
import 'leaflet/dist/leaflet.css'
import '@/styles/owner-live-map.css'
import '@/styles/owner-workspace.css'

type VehicleState = 'ON_LESSON' | 'IDLE' | 'AT_RTO' | 'BREAKDOWN'
type Position = { vehicle_id: string; name: string; latitude: number; longitude: number; speed_kmh: number; recorded_at: string; is_simulated: boolean }

const puneCenter: LatLngExpression = [18.5204, 73.8567]
const stateLabels: Record<VehicleState, string> = { ON_LESSON: 'On lesson', IDLE: 'Idle', AT_RTO: 'At RTO', BREAKDOWN: 'Breakdown' }
const stateColors: Record<VehicleState, string> = { ON_LESSON: '#2f8b61', IDLE: '#4785a5', AT_RTO: '#9a6db0', BREAKDOWN: '#d15c4f' }

function useLivePositions() {
  const [live, setLive] = useState<{ status: 'connecting' | 'live' | 'offline'; positions: Position[]; isSimulated: boolean }>({ status: 'connecting', positions: [], isSimulated: true })
  useSocket(
    '/api/v1/telemetry/live',
    (data) => {
      const { vehicles, is_simulated: isSimulated } = data as { vehicles: Position[]; is_simulated: boolean }
      setLive({ status: 'live', positions: vehicles, isSimulated })
    },
    () => setLive((current) => ({ ...current, status: 'offline', positions: [] })),
  )
  return live
}

export default function OwnerLiveMapPage() {
  const { status, positions, isSimulated } = useLivePositions()
  const fleet = useQuery({
    queryKey: ['owner-live-map', schoolDate()],
    refetchInterval: 30_000,
    queryFn: async () => {
      const [vehicles, bookings, instructors, learners, breakdowns, impacts] = await Promise.all([
        api.getFleet(), api.getBookings(schoolDate(), schoolDate()), api.getInstructors(), api.getLearners(), api.getBreakdowns(), api.getImpactAlerts(),
      ])
      const now = Date.now()
      return {
        vehicles, instructors, learners, impacts, breakdowns: breakdowns.filter((item) => !item.resolved_at),
        current: bookings.filter((item) => Date.parse(item.startAt) <= now && Date.parse(item.endAt) > now && !(isLesson(item) && item.status === 'COMPLETED')),
      }
    },
  })
  const resolve = useMutation({ mutationFn: api.resolveBreakdown })
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null)
  const [alertsOpen, setAlertsOpen] = useState(true)

  const { data } = fleet
  if (!data) return <PageQueryState
    className="owner-live-map-page"
    error={fleet.error}
    errorTitle="Could not load live map data"
    isPending={fleet.isPending}
    loadingLabel="Loading the fleet"
    onRetry={() => { void fleet.refetch() }}
  />

  const { vehicles, breakdowns, impacts, current } = data
  const bookingOf = (vehicleId: string) => current.find((item) => item.vehicleId === vehicleId)
  const stateOf = (vehicleId: string): VehicleState => breakdowns.some((item) => item.vehicle_id === vehicleId) ? 'BREAKDOWN'
    : { LESSON: 'ON_LESSON', RTO_DUTY: 'AT_RTO' }[bookingOf(vehicleId)?.kind as string] as VehicleState | undefined ?? 'IDLE'
  const peopleIn = (booking?: Booking) => ({
    driver: data.instructors.find((item) => item.id === booking?.instructorId)?.name ?? '—',
    learner: booking && isLesson(booking) ? data.learners.find((item) => item.id === booking.learnerId)?.name ?? '—' : '—',
  })
  const registration = (vehicleId: string) => vehicles.find((item) => item.id === vehicleId)?.registration ?? 'Vehicle'
  const selected = vehicles.find((item) => item.id === selectedVehicleId)
  const activeVehicles = vehicles.filter((item) => item.status !== 'RETIRED')
  const pendingImpacts = impacts.filter((item) => !item.outcome).length

  return (
    <main className="owner-live-map-page">
      <header className="live-map-heading">
        <div><p className="live-map-eyebrow">OWNER WORKSPACE / FLEET</p><h1>Live map</h1><p>Vehicles with a booking right now, around Pune.</p></div>
        <div className="live-map-heading-meta"><span className="live-map-status-dot" />{positions.length} on the map<span className="live-map-meta-divider">·</span><span>{status === 'live' ? 'Connected' : status === 'connecting' ? 'Connecting…' : 'Not connected'}</span></div>
      </header>

      <section className={`live-map-workspace${alertsOpen ? '' : ' alerts-closed'}`}>
        <div className="live-map-canvas">
          {isSimulated && <span className="live-map-simulation-label" title="Bookings and alerts are real. Positions and speeds come from a simulator.">Simulated GPS{status === 'live' && !positions.length && ' · no vehicle is sending a position'}</span>}
          <div className="live-map-counts" aria-label="Vehicle status counts">
            {(Object.keys(stateLabels) as VehicleState[]).map((state) => (
              <span key={state}><i style={{ backgroundColor: stateColors[state] }} />{stateLabels[state]} <strong>{activeVehicles.filter((item) => stateOf(item.id) === state).length}</strong></span>
            ))}
          </div>
          <button type="button" className="live-map-alert-toggle" aria-expanded={alertsOpen} onClick={() => setAlertsOpen((open) => !open)}>
            <Bell size={15} /><span>Alerts</span><b>{breakdowns.length + pendingImpacts}</b>
          </button>
          <MapContainer className="owner-live-leaflet" center={puneCenter} zoom={12} scrollWheelZoom>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {positions.map((item) => {
              const isSelected = selectedVehicleId === item.vehicle_id
              const state = stateOf(item.vehicle_id)
              return <CircleMarker
                key={item.vehicle_id}
                center={[item.latitude, item.longitude]}
                pathOptions={{ color: '#ffffff', fillColor: stateColors[state], fillOpacity: 0.95, weight: isSelected ? 4 : 2 }}
                radius={isSelected ? 10 : 8}
                eventHandlers={{ click: () => setSelectedVehicleId(item.vehicle_id) }}
              >
                <Tooltip direction="top" offset={[0, -8]}>{registration(item.vehicle_id)} · {stateLabels[state]}{item.is_simulated && ' · simulated'}</Tooltip>
              </CircleMarker>
            })}
          </MapContainer>
          {selected && <VehicleDetailPanel {...peopleIn(bookingOf(selected.id))} position={positions.find((item) => item.vehicle_id === selected.id)} state={stateOf(selected.id)} vehicle={selected} onClose={() => setSelectedVehicleId(null)} />}
          <div className="live-map-scale"><MapPin size={13} /> Pune, Maharashtra</div>
        </div>

        {alertsOpen && (
          <aside className="live-map-alerts" aria-label="Fleet alerts">
            <header className="live-map-alerts-header">
              <div><div><h2>Fleet and alerts</h2><p>{activeVehicles.length} vehicles · {breakdowns.length + pendingImpacts} need attention</p></div></div>
              <button type="button" aria-label="Close alerts drawer" onClick={() => setAlertsOpen(false)}><X size={17} /></button>
            </header>
            <section aria-label="Vehicle list" className="live-map-vehicle-list">
              <h3>Vehicles</h3>
              <div>
                {activeVehicles.map((item) => (
                  <button
                    aria-pressed={selectedVehicleId === item.id}
                    className={`live-map-vehicle-list-item${selectedVehicleId === item.id ? ' is-selected' : ''}`}
                    key={item.id}
                    onClick={() => setSelectedVehicleId(item.id)}
                    type="button"
                  >
                    <i style={{ backgroundColor: stateColors[stateOf(item.id)] }} />
                    <span><strong>{item.registration}</strong><small>{item.model}</small></span>
                    <em>{stateLabels[stateOf(item.id)]}</em>
                  </button>
                ))}
              </div>
            </section>
            <div className="live-map-alerts-subheading"><h3>Alerts</h3><span>{breakdowns.length + pendingImpacts}</span></div>
            <div className="live-map-alert-list">
              {resolve.error && <p role="alert">{resolve.error.message}</p>}
              {!breakdowns.length && !impacts.length && <p className="live-map-alert-description">No breakdowns or impacts.</p>}
              {breakdowns.map((item) => <article className="live-map-alert-card live-map-alert-card--breakdown" key={item.id}>
                <div className="live-map-alert-card-heading"><span><AlertTriangle size={16} /></span><b>Breakdown SOS</b><time><Clock3 size={11} /> {prettyDateTime(item.occurred_at)}</time></div>
                <p className="live-map-alert-vehicle"><strong>Vehicle</strong>{registration(item.vehicle_id)}</p>
                <p className="live-map-alert-description">{item.description}{item.location && ` · ${item.location}`}</p>
                <button className="live-map-alert-action live-map-alert-action--sos" type="button" disabled={resolve.isPending} onClick={() => resolve.mutate(item.id)}><Check size={14} /> Mark resolved</button>
              </article>)}
              {impacts.slice(0, 10).map((item) => <article className="live-map-alert-card live-map-alert-card--impact" key={item.id}>
                <div className="live-map-alert-card-heading"><span><ShieldAlert size={16} /></span><b>Impact alert{item.is_simulated && ' (simulated)'}</b><time><Clock3 size={11} /> {prettyDateTime(item.occurred_at)}</time></div>
                <p className="live-map-alert-vehicle"><strong>Vehicle</strong>{registration(item.vehicle_id)} · {item.g_force} g</p>
                <p className="live-map-impact-copy">{item.outcome === 'CONFIRMED' ? 'Confirmed by the instructor. The family was told.' : item.outcome === 'FALSE_ALARM' ? 'False alarm, says the instructor.' : 'Waiting for the instructor to confirm. The family is not told before that.'}</p>
              </article>)}
            </div>
          </aside>
        )}
      </section>
    </main>
  )
}

function VehicleDetailPanel({ vehicle, state, driver, learner, position, onClose }: {
  vehicle: FleetVehicle
  state: VehicleState
  driver: string
  learner: string
  position?: Position
  onClose: () => void
}) {
  return (
    <section className="live-map-vehicle-panel" aria-label={`${vehicle.registration} details`}>
      <header><span className={`live-map-vehicle-symbol live-map-vehicle-symbol--${state.toLowerCase()}`}><Navigation size={16} /></span><button type="button" aria-label="Close vehicle details" onClick={onClose}><X size={16} /></button></header>
      <div className="live-map-vehicle-title"><div><p>{vehicle.registration}</p><h2>{vehicle.model}</h2></div><span className={`live-map-state-pill live-map-state-pill--${state.toLowerCase()}`}><i />{stateLabels[state]}</span></div>
      <div className="live-map-detail-pair"><span>Instructor</span><strong>{driver}</strong></div>
      <div className="live-map-detail-pair"><span>Learner</span><strong>{learner}</strong></div>
      <div className="live-map-telemetry">
        <div><Gauge size={14} /><strong>{vehicle.odometer.toLocaleString('en-IN')} km</strong><small>Odometer</small></div>
        <div><Navigation size={14} /><strong>{position ? `${Math.round(position.speed_kmh)} km/h` : '—'}</strong><small>Speed</small></div>
      </div>
      <p className="live-map-vehicle-updated"><Clock3 size={11} />{position ? `Simulated position at ${prettyTime(schoolTime(position.recorded_at))}` : 'No position right now'}</p>
    </section>
  )
}
