import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Check, ChevronRight, X } from 'lucide-react'
import { api } from '@/lib/api'
import { prettyDate, prettyDateTime } from '@/lib/time'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'
import type { Breakdown, FleetVehicle, VehicleHealth } from '@/types/domain'
import '@/styles/owner-vehicles.css'
import '@/styles/owner-workspace.css'

type VehicleRecord = { vehicle: FleetVehicle; health: VehicleHealth; runningCost: number; breakdowns: Breakdown[] }

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

function scoreLabel(score: number | null) {
  if (score === null) return { label: 'Data missing', tone: 'pending' }
  if (score >= 85) return { label: 'Healthy', tone: 'healthy' }
  if (score >= 65) return { label: 'Watch', tone: 'watch' }
  return { label: 'Action needed', tone: 'action' }
}

export default function OwnerVehiclesPage() {
  const query = useQuery({
    queryKey: ['owner-vehicles'],
    queryFn: async () => {
      const [vehicles, health, breakdowns] = await Promise.all([api.getFleet(), api.getVehicleHealth(), api.getBreakdowns()])
      return health.flatMap((item): VehicleRecord[] => {
        const vehicle = vehicles.find((row) => row.id === item.vehicle_id)
        if (!vehicle) return []
        return [{
          vehicle, health: item, runningCost: Number(item.fuel_cost) + Number(item.maintenance_cost),
          breakdowns: breakdowns.filter((row) => row.vehicle_id === item.vehicle_id && Date.parse(row.occurred_at) >= Date.parse(item.window_start)),
        }]
      }).sort((left, right) => right.runningCost - left.runningCost)
    },
  })
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null)

  const records = query.data
  if (!records) return <PageQueryState
    className="owner-vehicles-page"
    error={query.error}
    errorTitle="Could not load vehicle data"
    isPending={query.isPending}
    loadingLabel="Loading vehicle health data"
    onRetry={() => { void query.refetch() }}
  />
  if (!records.length) return <main className="owner-vehicles-page"><EmptyState description="No vehicles are available in the fleet register." title="No vehicles found" /></main>

  const selected = records.find((record) => record.vehicle.id === selectedVehicleId)
  const { window_start: from, window_end: to } = records[0].health

  return (
    <main className="owner-vehicles-page">
      <header className="owner-vehicles-heading">
        <div><p className="owner-vehicles-eyebrow">OWNER WORKSPACE / FLEET</p><h1>Vehicles</h1><p>Distance, running cost, breakdowns and health across the fleet.</p></div>
        <span className="owner-vehicles-data-note">{prettyDate(from)} – {prettyDate(to)}</span>
      </header>

      <section className="owner-vehicles-table-card">
        <header className="owner-vehicles-table-heading"><div><h2>Vehicle performance</h2><p>{records.length} vehicles · select a row for details</p></div><span className="owner-vehicles-range-chip">All vehicles</span></header>
        <div className="owner-vehicles-table-scroll">
          <table className="owner-vehicles-table">
            <thead><tr><th>Vehicle</th><th>km</th><th>Running cost</th><th>₹/km</th><th>Breakdowns</th><th>Health</th><th aria-label="Details" /></tr></thead>
            <tbody>{records.map(({ vehicle, health, runningCost, breakdowns }) => {
              const isRepeat = breakdowns.length > 1
              return (
                <tr key={vehicle.id} className={isRepeat ? 'owner-vehicle-row--repeat' : ''} onClick={() => setSelectedVehicleId(vehicle.id)}>
                  <td><div className="owner-vehicle-name"><span className={`owner-vehicle-type-icon owner-vehicle-type-icon--${vehicle.type.toLowerCase()}`}>{vehicle.type === 'CAR' ? 'C' : 'S'}</span><div><strong>{vehicle.registration}</strong><small>{vehicle.model} · {vehicle.name}</small></div></div></td>
                  <td>{health.distance_km ? `${health.distance_km.toLocaleString('en-IN')} km` : <span className="owner-na-value">N/A <small>Not recorded</small></span>}</td>
                  <td><strong className="owner-cost-value">{currency.format(runningCost)}</strong></td>
                  <td>{health.cost_per_km ? <strong className="owner-per-km-value">₹{health.cost_per_km}</strong> : <span className="owner-na-value">N/A</span>}</td>
                  <td><span className={`owner-breakdown-count${isRepeat ? ' is-repeat' : ''}`}>{isRepeat && <AlertTriangle size={12} />}{breakdowns.length}{isRepeat && <small>Repeat</small>}</span></td>
                  <td><HealthBadge score={health.health_score} /></td>
                  <td><button className="owner-vehicle-open" type="button" aria-label={`View ${vehicle.registration}`} onClick={(event) => { event.stopPropagation(); setSelectedVehicleId(vehicle.id) }}><ChevronRight size={16} /></button></td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      </section>

      {selected && <VehicleDetailDrawer record={selected} onClose={() => setSelectedVehicleId(null)} />}
    </main>
  )
}

function HealthBadge({ score }: { score: number | null }) {
  const { label, tone } = scoreLabel(score)
  return <span className={`owner-health-badge owner-health-badge--${tone}`}><i aria-hidden="true" /><strong>{score ?? '—'}</strong><small>{label}</small></span>
}

function VehicleDetailDrawer({ record: { vehicle, health, runningCost, breakdowns }, onClose }: { record: VehicleRecord; onClose: () => void }) {
  const costs = [{ name: 'Fuel', value: Number(health.fuel_cost) }, { name: 'Service', value: Number(health.maintenance_cost) }]

  return (
    <div className="owner-vehicle-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="owner-vehicle-drawer" role="dialog" aria-modal="true" aria-labelledby="owner-vehicle-drawer-title">
        <header className="owner-vehicle-drawer-header">
          <div><p className="owner-vehicles-eyebrow">VEHICLE DETAIL</p><h2 id="owner-vehicle-drawer-title">{vehicle.registration}</h2><p>{vehicle.model} · {vehicle.name}</p></div>
          <button type="button" aria-label="Close vehicle details" onClick={onClose}><X size={18} /></button>
        </header>
        {breakdowns.length > 1 && <div className="owner-repeat-alert"><AlertTriangle size={15} /><span><strong>Repeat breakdowns</strong> · {breakdowns.length} recorded</span></div>}
        {health.missing_inputs.length > 0 && <section className="owner-missing-data-warning" aria-label="Missing data warnings"><h3><AlertTriangle size={14} /> No score until this is recorded</h3><ul>{health.missing_inputs.map((item) => <li key={item}>{item.replaceAll('_', ' ')}</li>)}</ul></section>}

        <section className="owner-vehicle-detail-stats">
          <div><span>Running cost</span><strong>{currency.format(runningCost)}</strong></div>
          <div><span>Distance</span><strong>{health.distance_km ? `${health.distance_km.toLocaleString('en-IN')} km` : 'N/A'}</strong></div>
          <div><span>Cost / km</span><strong>{health.cost_per_km ? `₹${health.cost_per_km}` : 'N/A'}</strong></div>
        </section>

        {runningCost > 0 && <section className="owner-vehicle-detail-section owner-cost-breakdown">
          <header><div><h3>Cost breakdown</h3><p>From the fuel and service logs</p></div><span>{currency.format(runningCost)}</span></header>
          <div className="owner-cost-legend">{costs.map((item) => <div key={item.name}><span>{item.name}</span><strong>{currency.format(item.value)}</strong></div>)}</div>
        </section>}

        <section className="owner-vehicle-detail-section owner-breakdown-history">
          <header><div><h3>Breakdown history</h3><p>Since {prettyDate(health.window_start)}</p></div><span className={breakdowns.length > 1 ? 'owner-history-count is-repeat' : 'owner-history-count'}>{breakdowns.length}</span></header>
          {breakdowns.length ? <ol>{breakdowns.map((event) => <li key={event.id}><span className={`owner-history-dot owner-history-dot--${event.resolved_at ? 'resolved' : 'open'}`} /><div><strong>{event.description}</strong><p>{event.location && `${event.location} · `}{prettyDateTime(event.occurred_at)}</p><small>{event.resolved_at ? 'Repaired' : 'Still open'}</small></div></li>)}</ol>
            : <div className="owner-history-empty"><Check size={15} />No breakdowns recorded for this vehicle.</div>}
        </section>

        <section className="owner-vehicle-detail-section owner-score-inputs">
          <header><div><h3>Health score</h3><p>Starts at 100. Points come off for the reasons below.</p></div><HealthBadge score={health.health_score} /></header>
          {health.deductions.length ? <ul>{health.deductions.map((item) => <li key={item.reason}>{item.reason.replaceAll('_', ' ')}: −{item.points}</li>)}</ul> : <p>No deductions.</p>}
        </section>
      </aside>
    </div>
  )
}
