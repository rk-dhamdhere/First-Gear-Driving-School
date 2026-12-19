import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Gauge,
  Wrench,
  X,
} from 'lucide-react'
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts'
import { api } from '@/lib/api'
import { Can } from '@/components/shared/Can'
import { PhaseTwoChip } from '@/components/shared/PhaseTwoChip'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import type { MockVehicle } from '@/mocks/types'
import '@/styles/owner-vehicles.css'

type ScoreFactor = 'engine' | 'tyres' | 'papers' | 'service'
type ScoreInputs = Record<ScoreFactor, number | null>
type BreakdownEvent = { id: string; date: string; time: string; issue: string; area: string; status: 'RESOLVED' | 'OPEN' }
type VehicleAnalytics = {
  vehicle: MockVehicle
  fuelCost: number
  serviceCost: number
  repairCost: number
  runningCost: number
  distanceKm: number
  breakdowns: BreakdownEvent[]
  scores: ScoreInputs
  serviceDataAvailable: boolean
}

const scoreFactors: { key: ScoreFactor; label: string }[] = [
  { key: 'engine', label: 'Engine & transmission' },
  { key: 'tyres', label: 'Tyres & brakes' },
  { key: 'papers', label: 'Safety & papers' },
  { key: 'service', label: 'Service condition' },
]
const pieColors = ['#4c956c', '#5686a5', '#e4a247']
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const emptyVehicles: MockVehicle[] = []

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

function prettyDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${date}T12:00:00`))
}

function initialScores(index: number): ScoreInputs {
  return {
    engine: Math.max(50, 95 - ((index * 7) % 42)),
    tyres: Math.max(48, 91 - ((index * 11) % 39)),
    papers: index % 7 === 0 ? null : Math.max(55, 96 - ((index * 9) % 38)),
    service: index % 6 === 0 ? null : Math.max(50, 93 - ((index * 5) % 40)),
  }
}

function initialBreakdowns(index: number, today: string, area: string): BreakdownEvent[] {
  const counts = [0, 2, 0, 1, 0, 3, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 0]
  const issues = ['Battery failure', 'Brake inspection', 'Clutch adjustment', 'Tyre puncture', 'Engine warning']
  return Array.from({ length: counts[index % counts.length] }, (_, eventIndex) => ({
    id: `breakdown-${index}-${eventIndex}`,
    date: dateOffset(today, -(eventIndex * 12 + index + 3)),
    time: `${String(9 + ((index + eventIndex) % 8)).padStart(2, '0')}:${eventIndex % 2 === 0 ? '20' : '45'}`,
    issue: issues[(index + eventIndex) % issues.length],
    area,
    status: eventIndex === 0 && index % 4 === 1 ? 'OPEN' : 'RESOLVED',
  }))
}

function buildAnalytics(vehicles: MockVehicle[], today: string, overrides: Record<string, ScoreInputs>): VehicleAnalytics[] {
  return vehicles.map((vehicle, index) => {
    const breakdowns = initialBreakdowns(index, today, vehicle.area)
    const fuelCost = 17_400 + index * 1_180 + (index % 3) * 950
    const serviceCost = 4_800 + index * 620 + (index % 4) * 540
    const repairCost = breakdowns.length * (1_450 + (index % 3) * 400) + (index % 5 === 0 ? 500 : 0)
    return {
      vehicle,
      fuelCost,
      serviceCost,
      repairCost,
      runningCost: fuelCost + serviceCost + repairCost,
      distanceKm: index === 17 ? 0 : 1_320 + index * 415,
      breakdowns,
      scores: overrides[vehicle.id] ?? initialScores(index),
      serviceDataAvailable: index % 6 !== 0,
    }
  })
}

function healthScore(scores: ScoreInputs) {
  const values = Object.values(scores).filter((value): value is number => value !== null)
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null
}

function scoreLabel(score: number | null, complete: boolean) {
  if (score === null) return { label: 'Pending', tone: 'pending' }
  if (!complete) return { label: 'Provisional', tone: 'provisional' }
  if (score >= 85) return { label: 'Healthy', tone: 'healthy' }
  if (score >= 65) return { label: 'Watch', tone: 'watch' }
  return { label: 'Action needed', tone: 'action' }
}

export default function OwnerVehiclesPage() {
  const vehiclesQuery = useQuery({ queryKey: ['owner-vehicle-health'], queryFn: api.getVehicles, staleTime: 30_000 })
  const todayQuery = useQuery({ queryKey: ['owner-vehicle-health-today'], queryFn: api.getToday, staleTime: 30_000 })
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null)
  const [scoreOverrides, setScoreOverrides] = useState<Record<string, ScoreInputs>>({})
  const today = todayQuery.data ?? localDate()
  const vehicles = vehiclesQuery.data ?? emptyVehicles
  const analytics = useMemo(() => buildAnalytics(vehicles, today, scoreOverrides), [scoreOverrides, today, vehicles])
  const sortedVehicles = useMemo(() => [...analytics].sort((left, right) => right.runningCost - left.runningCost), [analytics])
  const selectedVehicle = analytics.find((record) => record.vehicle.id === selectedVehicleId)
  const totalRunningCost = analytics.reduce((sum, record) => sum + record.runningCost, 0)
  const repeatCount = analytics.filter((record) => record.breakdowns.length > 1).length
  const averageCostPerKm = analytics.filter((record) => record.distanceKm > 0)
    .reduce((sum, record) => sum + record.runningCost, 0)
    / (analytics.reduce((sum, record) => sum + record.distanceKm, 0) || 1)

  const isPending = vehiclesQuery.isPending || todayQuery.isPending
  const isError = vehiclesQuery.isError || todayQuery.isError || !vehiclesQuery.data || !todayQuery.data
  const pageState = (isPending || isError) && <PageQueryState
    className="owner-vehicles-page"
    error={isError ? vehiclesQuery.error ?? todayQuery.error ?? new Error('Vehicle data is unavailable.') : undefined}
    errorTitle="Could not load vehicle data"
    isPending={isPending}
    loadingLabel="Loading vehicle health data"
    onRetry={() => { void Promise.all([vehiclesQuery.refetch(), todayQuery.refetch()]) }}
  />
  if (pageState) return pageState
  if (!analytics.length) return <main className="owner-vehicles-page"><EmptyState description="No vehicles are available in the fleet register." title="No vehicles found" /></main>

  function updateScore(vehicleId: string, factor: ScoreFactor, rawValue: string) {
    const current = analytics.find((record) => record.vehicle.id === vehicleId)
    if (!current) return
    const parsed = rawValue === '' ? null : Math.max(0, Math.min(100, Number(rawValue)))
    setScoreOverrides((existing) => ({
      ...existing,
      [vehicleId]: { ...(existing[vehicleId] ?? current.scores), [factor]: parsed },
    }))
  }

  return (
    <Can action="fleet.cost.view" fallback={<main className="owner-vehicles-page"><PermissionDenied description="Fleet running costs and cost per kilometre are restricted to owner accounts." title="Fleet cost data restricted" /></main>}>
    <main className="owner-vehicles-page">
      <header className="owner-vehicles-heading">
        <div><p className="owner-vehicles-eyebrow">OWNER WORKSPACE / FLEET</p><h1>Vehicle health</h1><p>Running costs, reliability, and condition scores across the fleet.</p></div>
        <span className="owner-vehicles-data-note"><CircleHelp size={13} />Illustrative demo data</span>
      </header>

      <section className="owner-vehicles-summary" aria-label="Fleet health summary">
        <article><span className="owner-vehicles-summary-icon"><Gauge size={16} /></span><div><small>Total running cost</small><strong>{currency.format(totalRunningCost)}</strong><span>Fuel, service, and repairs</span></div></article>
        <article><span className="owner-vehicles-summary-icon owner-vehicles-summary-icon--blue"><ClipboardList size={16} /></span><div><small className="owner-vehicles-phase-label">Fleet average cost / km <PhaseTwoChip /></small><strong>{currency.format(averageCostPerKm)}</strong><span>Weighted by recorded distance</span></div></article>
        <article className={repeatCount ? 'has-repeat-breakdowns' : ''}><span className="owner-vehicles-summary-icon owner-vehicles-summary-icon--red"><AlertTriangle size={16} /></span><div><small>Repeat breakdowns</small><strong>{repeatCount} vehicles</strong><span>More than one breakdown logged</span></div></article>
      </section>

      <section className="owner-vehicles-table-card">
        <header className="owner-vehicles-table-heading"><div><h2>Fleet performance</h2><p>{analytics.length} vehicles · running cost and reliability indicators</p></div><span className="owner-vehicles-range-chip">ALL VEHICLES</span></header>
        <div className="owner-vehicles-table-scroll">
          <table className="owner-vehicles-table">
            <thead><tr><th>Vehicle</th><th>Running cost</th><th>Distance</th><th>₹ / km</th><th>Breakdowns</th><th>Health score</th><th aria-label="Details" /></tr></thead>
            <tbody>{sortedVehicles.map((record) => {
              const score = healthScore(record.scores)
              const scoreStatus = scoreLabel(score, Object.values(record.scores).every((value) => value !== null))
              const repeat = record.breakdowns.length > 1
              return (
                <tr key={record.vehicle.id} className={repeat ? 'owner-vehicle-row--repeat' : ''} onClick={() => setSelectedVehicleId(record.vehicle.id)}>
                  <td><div className="owner-vehicle-name"><span className={`owner-vehicle-type-icon owner-vehicle-type-icon--${record.vehicle.type.toLowerCase()}`}>{record.vehicle.type === 'CAR' ? 'C' : 'S'}</span><div><strong>{record.vehicle.registration}</strong><small>{record.vehicle.model} · {record.vehicle.area}</small></div></div></td>
                  <td><strong className="owner-cost-value">{currency.format(record.runningCost)}</strong><small className="owner-cost-subtext">Fuel {currency.format(record.fuelCost)} · Service {currency.format(record.serviceCost)} · Repairs {currency.format(record.repairCost)}</small></td>
                  <td>{record.distanceKm > 0 ? `${record.distanceKm.toLocaleString('en-IN')} km` : <span className="owner-na-value">N/A <small>Distance not recorded</small></span>}</td>
                  <td>{record.distanceKm > 0 ? <strong className="owner-per-km-value">{currency.format(record.runningCost / record.distanceKm)}</strong> : <span className="owner-na-value">N/A</span>}</td>
                  <td><span className={`owner-breakdown-count${repeat ? ' is-repeat' : ''}`}>{repeat && <AlertTriangle size={12} />}{record.breakdowns.length}{repeat && <small>Repeat</small>}</span></td>
                  <td><HealthBadge score={score} tone={scoreStatus.tone} label={scoreStatus.label} /></td>
                  <td><button className="owner-vehicle-open" type="button" aria-label={`View ${record.vehicle.registration}`} onClick={(event) => { event.stopPropagation(); setSelectedVehicleId(record.vehicle.id) }}><ChevronRight size={16} /></button></td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      </section>

      {selectedVehicle && <VehicleDetailDrawer
        record={selectedVehicle}
        today={today}
        onClose={() => setSelectedVehicleId(null)}
        onUpdateScore={(factor, value) => updateScore(selectedVehicle.vehicle.id, factor, value)}
      />}
    </main>
    </Can>
  )
}

function HealthBadge({ score, tone, label }: { score: number | null; tone: string; label: string }) {
  return <span className={`owner-health-badge owner-health-badge--${tone}`}><strong>{score === null ? '—' : score}</strong><small>{label}</small></span>
}

function VehicleDetailDrawer({
  record,
  today,
  onClose,
  onUpdateScore,
}: {
  record: VehicleAnalytics
  today: string
  onClose: () => void
  onUpdateScore: (factor: ScoreFactor, value: string) => void
}) {
  const score = healthScore(record.scores)
  const scoreState = scoreLabel(score, Object.values(record.scores).every((value) => value !== null))
  const breakdownData = [
    { name: 'Fuel', value: record.fuelCost },
    { name: 'Service', value: record.serviceCost },
    { name: 'Repairs', value: record.repairCost },
  ]
  const warnings = [
    ...(record.distanceKm === 0 ? ['No distance reading is available; cost per kilometre is N/A.'] : []),
    ...(!record.serviceDataAvailable ? ['Service log data is incomplete; the service cost may be understated.'] : []),
    ...scoreFactors.filter(({ key }) => record.scores[key] === null).map(({ label }) => `${label} score is missing.`),
  ]
  const breakdowns = [...record.breakdowns].sort((left, right) => right.date.localeCompare(left.date))

  return (
    <div className="owner-vehicle-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="owner-vehicle-drawer" role="dialog" aria-modal="true" aria-labelledby="owner-vehicle-drawer-title">
        <header className="owner-vehicle-drawer-header">
          <div><p className="owner-vehicles-eyebrow">VEHICLE DETAIL</p><h2 id="owner-vehicle-drawer-title">{record.vehicle.registration}</h2><p>{record.vehicle.model} · {record.vehicle.area}</p></div>
          <button type="button" aria-label="Close vehicle details" onClick={onClose}><X size={18} /></button>
        </header>
        {record.breakdowns.length > 1 && <div className="owner-repeat-alert"><AlertTriangle size={15} /><span><strong>Repeat breakdowns</strong> · {record.breakdowns.length} events recorded</span></div>}
        {warnings.length > 0 && <section className="owner-missing-data-warning" aria-label="Missing data warnings"><h3><AlertTriangle size={14} /> Data quality warnings</h3><ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></section>}

        <section className="owner-vehicle-detail-stats">
          <div><span>Running cost</span><strong>{currency.format(record.runningCost)}</strong></div>
          <div><span>Distance</span><strong>{record.distanceKm ? `${record.distanceKm.toLocaleString('en-IN')} km` : 'N/A'}</strong></div>
          <div><span>Cost / km</span><strong>{record.distanceKm ? currency.format(record.runningCost / record.distanceKm) : 'N/A'}</strong></div>
        </section>

        <section className="owner-vehicle-detail-section owner-cost-breakdown">
          <header><div><h3>Cost breakdown</h3><p>Recorded running costs</p></div><span>{currency.format(record.runningCost)}</span></header>
          <div className="owner-cost-chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={breakdownData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={67} paddingAngle={3} stroke="none">
                  {breakdownData.map((item, index) => <Cell key={item.name} fill={pieColors[index]} />)}
                </Pie>
                <Tooltip formatter={(value) => currency.format(Number(value))} contentStyle={{ border: '1px solid #e2e9e4', borderRadius: 8, fontSize: 10 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="owner-cost-chart-center"><strong>{currency.format(record.runningCost)}</strong><span>Total cost</span></div>
          </div>
          <div className="owner-cost-legend">{breakdownData.map((item, index) => <div key={item.name}><i style={{ backgroundColor: pieColors[index] }} /><span>{item.name}</span><strong>{currency.format(item.value)}</strong></div>)}</div>
        </section>

        <section className="owner-vehicle-detail-section owner-breakdown-history">
          <header><div><h3>Breakdown history</h3><p>{record.breakdowns.length} logged event{record.breakdowns.length === 1 ? '' : 's'}</p></div><span className={record.breakdowns.length > 1 ? 'owner-history-count is-repeat' : 'owner-history-count'}>{record.breakdowns.length}</span></header>
          {breakdowns.length ? <ol>{breakdowns.map((event) => <li key={event.id}><span className={`owner-history-dot owner-history-dot--${event.status.toLowerCase()}`} /><div><strong>{event.issue}</strong><p>{event.area} · {prettyDate(event.date)} at {event.time}</p><small>{event.status === 'OPEN' ? 'Requires follow-up' : 'Repair completed'}</small></div></li>)}</ol>
            : <div className="owner-history-empty"><Check size={15} />No breakdowns recorded for this vehicle.</div>}
        </section>

        <section className="owner-vehicle-detail-section owner-score-inputs">
          <header><div><h3>Health score inputs</h3><p>Enter 0–100 condition ratings; score updates live.</p></div><HealthBadge score={score} tone={scoreState.tone} label={scoreState.label} /></header>
          <div className="owner-score-grid">{scoreFactors.map(({ key, label }) => (
            <label key={key}>{label}<span><input aria-label={label} type="number" min="0" max="100" step="1" value={record.scores[key] ?? ''} placeholder="—" onChange={(event) => onUpdateScore(key, event.target.value)} /><small>/ 100</small></span></label>
          ))}</div>
          <div className="owner-score-formula"><Gauge size={13} />Health score is the average of available inputs ({Object.values(record.scores).filter((value) => value !== null).length}/4 reported).</div>
        </section>
        <footer className="owner-vehicle-drawer-footer"><Wrench size={13} />Demo score inputs are kept in this page session only · {prettyDate(today)}</footer>
      </aside>
    </div>
  )
}
