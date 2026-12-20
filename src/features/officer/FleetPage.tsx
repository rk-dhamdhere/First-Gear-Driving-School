import { useState, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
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
import { prettyDate, schoolDate, schoolTime, toInstant } from '@/lib/time'
import type { FleetVehicle } from '@/types/domain'
import '@/styles/officer-fleet.css'

type FleetTab = 'vehicles' | 'service' | 'fuel' | 'fines'
type Paper = { kind: string; dueDate: string | null }

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

const daysUntil = (dueDate: string) => Math.round((Date.parse(dueDate) - Date.parse(schoolDate())) / 86_400_000)
const papersOf = (vehicle: FleetVehicle): Paper[] => [
  { kind: 'Insurance', dueDate: vehicle.insuranceDue }, { kind: 'PUC', dueDate: vehicle.pucDue }, { kind: 'Service', dueDate: vehicle.serviceDue },
]
const formText = (form: FormData, name: string) => String(form.get(name) ?? '').trim()

export default function FleetPage() {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['officer-fleet'],
    queryFn: async () => {
      const [vehicles, services, fuels, fines, instructors, breakdowns] = await Promise.all([
        api.getFleet(), api.getMaintenance(), api.getFuelRecords(), api.getFines(), api.getInstructors(), api.getBreakdowns(),
      ])
      return { vehicles, services, fuels, fines, instructors, breakdowns }
    },
  })
  const [openedAt] = useState(() => schoolTime(new Date()))
  const [activeTab, setActiveTab] = useState<FleetTab>('vehicles')
  const [notice, setNotice] = useState('')
  const save = useMutation({
    mutationFn: ({ send }: { send: () => Promise<unknown>; message: string; form?: HTMLFormElement }) => send(),
    onSuccess: (_, { message, form }) => { setNotice(message); form?.reset() },
    onError: () => setNotice(''),
  })

  if (!data) return <PageQueryState className="officer-fleet-page" error={error} errorTitle="Could not load fleet records" isPending={isPending} loadingLabel="Loading fleet records" onRetry={() => { void refetch() }} />
  const { vehicles, services, fuels, fines, instructors } = data
  if (!vehicles.length) return <main className="officer-fleet-page"><EmptyState description="No vehicles are available in the fleet register." title="No fleet records" /></main>

  const today = schoolDate()
  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]))
  const papersDue = vehicles.flatMap(papersOf).filter(({ dueDate }) => dueDate && daysUntil(dueDate) <= 30).length
  const reviewFines = fines.filter((fine) => !fine.instructor_id).length
  const openBreakdowns = data.breakdowns.filter((item) => !item.resolved_at)
  const nameOf = (vehicleId: string) => vehicleById.get(vehicleId)?.registration ?? 'Unknown vehicle'
  const vehicleOptions = <><option value="">Select a vehicle</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registration} · {vehicle.model}</option>)}</>

  function submitForm(event: FormEvent<HTMLFormElement>, message: string, send: (form: FormData) => Promise<unknown>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    save.mutate({ form, message: `${message} for ${nameOf(formText(values, 'vehicle'))}.`, send: () => send(values) })
  }

  const recordService = (event: FormEvent<HTMLFormElement>) => submitForm(event, 'Service log added', (form) => api.addMaintenance({
    vehicle_id: formText(form, 'vehicle'), service_date: formText(form, 'date'), description: formText(form, 'description'),
    odometer_km: Number(form.get('odometer')), cost: Number(form.get('cost')),
  }))
  const recordFuel = (event: FormEvent<HTMLFormElement>) => submitForm(event, 'Fuel entry recorded', (form) => api.addFuelRecord({
    vehicle_id: formText(form, 'vehicle'), filled_at: toInstant(formText(form, 'date'), formText(form, 'time')),
    odometer_km: Number(form.get('odometer')), litres: Number(form.get('litres')), cost: Number(form.get('cost')),
  }))
  const recordFine = (event: FormEvent<HTMLFormElement>) => submitForm(event, 'Fine recorded', (form) => api.addFine({
    vehicle_id: formText(form, 'vehicle'), challan_number: formText(form, 'challan'), violation_at: toInstant(formText(form, 'date'), formText(form, 'time')),
    description: formText(form, 'description'), amount: Number(form.get('amount')),
  }))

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

      {save.error && <p className="fleet-missing-value" role="alert">{save.error.message}</p>}

      <section className="fleet-metrics" aria-label="Fleet overview">
        <article><span className="fleet-metric-icon fleet-metric-icon--blue"><Gauge size={17} /></span><div><small>Fleet size</small><strong>{vehicles.length}</strong><span>Cars and scooters</span></div></article>
        <article><span className="fleet-metric-icon fleet-metric-icon--amber"><CalendarDays size={17} /></span><div><small>Papers and service due</small><strong>{papersDue}</strong><span>Expired or due in 30 days</span></div></article>
        <article><span className="fleet-metric-icon fleet-metric-icon--red"><AlertTriangle size={17} /></span><div><small>Fines for review</small><strong>{reviewFines}</strong><span>No instructor found for the time</span></div></article>
      </section>

      <nav className="fleet-tabs" role="tablist" aria-label="Fleet sections">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={activeTab === id} className={activeTab === id ? 'is-active' : ''} onClick={() => setActiveTab(id)}><Icon size={15} />{label}{id === 'fines' && reviewFines > 0 && <span className="fleet-tab-count">{reviewFines}</span>}</button>)}
      </nav>

      {activeTab === 'vehicles' && (
        <section className="fleet-panel">
          <header className="fleet-panel-heading"><div><h2>Vehicle register</h2><p>Current status and statutory paper due dates.</p></div><span className="fleet-caption">PAPER STATUS AS OF {prettyDate(today).toUpperCase()}</span></header>
          <div className="fleet-table-scroll">
            <table className="fleet-table">
              <thead><tr><th>Vehicle</th><th>Type</th><th>Status</th><th>Insurance</th><th>PUC</th><th>Service</th><th>Odometer</th></tr></thead>
              <tbody>{vehicles.map((vehicle) => (
                <tr key={vehicle.id}>
                  <td><strong>{vehicle.registration}</strong><small>{vehicle.name} · {vehicle.model}</small></td>
                  <td><span className={`fleet-type-pill fleet-type-pill--${vehicle.type.toLowerCase()}`}>{vehicle.type === 'CAR' ? 'Car' : 'Scooter'}</span></td>
                  <td><span className={`fleet-availability fleet-availability--${vehicle.status === 'ACTIVE' ? 'available' : 'maintenance'}`}><i />{vehicle.status.toLowerCase()}</span></td>
                  {papersOf(vehicle).map((paper) => <td key={paper.kind}><PaperBadge paper={paper} /></td>)}
                  <td>{vehicle.odometer.toLocaleString('en-IN')} km</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {openBreakdowns.map((item) => (
            <div className="fleet-fine-note" key={item.id}><AlertTriangle size={14} /><span><strong>{nameOf(item.vehicle_id)} broke down</strong> · {item.description}{item.location && ` · ${item.location}`}</span>
              <button className="fleet-primary-button" disabled={save.isPending} onClick={() => save.mutate({ message: `${nameOf(item.vehicle_id)} is marked as repaired.`, send: () => api.resolveBreakdown(item.id) })} type="button">Mark repaired</button></div>
          ))}
        </section>
      )}

      {activeTab === 'service' && (
        <div className="fleet-log-layout">
          <section className="fleet-panel fleet-log-list">
            <header className="fleet-panel-heading"><div><h2>Service history</h2><p>Maintenance and repair entries by vehicle.</p></div><span className="fleet-record-count">{services.length} entries</span></header>
            <div className="fleet-table-scroll"><table className="fleet-table fleet-table--logs"><thead><tr><th>Date</th><th>Vehicle</th><th>Service</th><th>Odometer</th><th>Cost</th></tr></thead><tbody>
              {services.map((entry) => <tr key={entry.id}><td>{prettyDate(entry.service_date)}</td><td><strong>{nameOf(entry.vehicle_id)}</strong></td><td>{entry.description}</td><td>{entry.odometer_km.toLocaleString('en-IN')} km</td><td>{currency.format(Number(entry.cost))}</td></tr>)}
              {!services.length && <tr><td colSpan={5}>No service records yet.</td></tr>}
            </tbody></table></div>
          </section>
          <form className="fleet-form-panel" onSubmit={recordService}>
            <h2><Wrench size={17} /> Add service record</h2>
            <label className="fleet-field">Vehicle<select name="vehicle" required>{vehicleOptions}</select></label>
            <div className="fleet-form-grid"><label className="fleet-field">Service date<input defaultValue={today} max={today} name="date" required type="date" /></label><label className="fleet-field">Odometer (km)<input min="0" name="odometer" required type="number" /></label></div>
            <label className="fleet-field">Service / repair<input name="description" placeholder="e.g. Brake inspection, front pads checked" required /></label>
            <label className="fleet-field">Cost (₹)<input defaultValue="0" min="0" name="cost" required step="0.01" type="number" /></label>
            <button type="submit" className="fleet-primary-button" disabled={save.isPending}><Plus size={15} /> Save service log</button>
          </form>
        </div>
      )}

      {activeTab === 'fuel' && (
        <div className="fleet-log-layout">
          <section className="fleet-panel fleet-log-list">
            <header className="fleet-panel-heading"><div><h2>Fuel history</h2><p>Fuel purchases with odometer readings.</p></div><span className="fleet-record-count">{fuels.length} entries</span></header>
            <div className="fleet-table-scroll"><table className="fleet-table fleet-table--logs"><thead><tr><th>Date</th><th>Vehicle</th><th>Odometer</th><th>Fuel (L)</th><th>Cost</th><th>Rate / L</th></tr></thead><tbody>
              {fuels.map((entry) => <tr key={entry.id}><td>{prettyDate(entry.filled_at)}</td><td><strong>{nameOf(entry.vehicle_id)}</strong></td><td>{entry.odometer_km.toLocaleString('en-IN')} km</td><td>{Number(entry.litres).toFixed(1)} L</td><td>{currency.format(Number(entry.cost))}</td><td>{currency.format(Number(entry.cost) / Number(entry.litres))}</td></tr>)}
              {!fuels.length && <tr><td colSpan={6}>No fuel records yet.</td></tr>}
            </tbody></table></div>
          </section>
          <form className="fleet-form-panel" onSubmit={recordFuel}>
            <h2><Fuel size={17} /> Add fuel entry</h2>
            <label className="fleet-field">Vehicle<select name="vehicle" required>{vehicleOptions}</select></label>
            <div className="fleet-form-grid"><label className="fleet-field">Fuel date<input defaultValue={today} max={today} name="date" required type="date" /></label><label className="fleet-field">Time<input defaultValue={openedAt} name="time" required type="time" /></label></div>
            <label className="fleet-field">Odometer (km)<input min="0" name="odometer" required type="number" /></label>
            <div className="fleet-form-grid"><label className="fleet-field">Litres<input min="0.01" name="litres" placeholder="0.0" required step="0.01" type="number" /></label><label className="fleet-field">Total cost (₹)<input min="0.01" name="cost" placeholder="0" required step="0.01" type="number" /></label></div>
            <button type="submit" className="fleet-primary-button" disabled={save.isPending}><Plus size={15} /> Save fuel log</button>
          </form>
        </div>
      )}

      {activeTab === 'fines' && (
        <div className="fleet-fines-layout">
          <section className="fleet-panel">
            <header className="fleet-panel-heading"><div><h2>Traffic fines</h2><p>Each fine is matched to the instructor booked on the car at that time.</p></div><span className="fleet-review-indicator"><AlertTriangle size={13} />{reviewFines} need review</span></header>
            <div className="fleet-table-scroll"><table className="fleet-table fleet-table--fines"><thead><tr><th>Date & time</th><th>Vehicle</th><th>Reason</th><th>Challan</th><th>Amount</th><th>Attributed driver</th><th>Review status</th></tr></thead><tbody>
              {fines.map((fine) => <tr key={fine.id}>
                <td><strong>{prettyDate(fine.violation_at)}</strong><small>{schoolTime(fine.violation_at)}</small></td>
                <td><strong>{nameOf(fine.vehicle_id)}</strong></td>
                <td>{fine.description}</td><td>{fine.challan_number}</td><td>{currency.format(Number(fine.amount))}</td>
                <td>{instructors.find((item) => item.id === fine.instructor_id)?.name ?? <span className="fleet-missing-value">Not found</span>}</td>
                <td><AttributionBadge state={fine.instructor_id ? 'attributed' : 'missing'} /></td>
              </tr>)}
              {!fines.length && <tr><td colSpan={7}>No fines recorded.</td></tr>}
            </tbody></table></div>
            <div className="fleet-fine-note"><AlertTriangle size={14} /><span>A fine with no booking on the car at that time is flagged, so an officer can find out who drove.</span></div>
          </section>
          <form className="fleet-form-panel fleet-fine-form" onSubmit={recordFine}>
            <h2><ClipboardList size={17} /> Add fine</h2>
            <label className="fleet-field">Vehicle<select name="vehicle" required>{vehicleOptions}</select></label>
            <label className="fleet-field">Challan number<input name="challan" required /></label>
            <div className="fleet-form-grid"><label className="fleet-field">Fine date<input defaultValue={today} max={today} name="date" required type="date" /></label><label className="fleet-field">Time<input defaultValue="09:00" name="time" required type="time" /></label></div>
            <label className="fleet-field">Reason<input name="description" placeholder="e.g. Parking notice" required /></label>
            <label className="fleet-field">Fine amount (₹)<input min="0.01" name="amount" placeholder="0" required step="0.01" type="number" /></label>
            <button type="submit" className="fleet-primary-button" disabled={save.isPending}><Plus size={15} /> Save fine</button>
          </form>
        </div>
      )}
    </main>
  )
}

function PaperBadge({ paper: { kind, dueDate } }: { paper: Paper }) {
  if (!dueDate) return <span className="fleet-missing-value">Not recorded</span>
  const remaining = daysUntil(dueDate)
  const state = remaining < 0 ? 'expired' : remaining <= 30 ? 'due' : 'valid'
  const label = remaining < 0 ? `${kind === 'Service' ? 'Overdue' : 'Expired'} ${-remaining}d` : remaining <= 30 ? `Due in ${remaining}d` : 'Valid'
  return <span className={`fleet-paper-badge fleet-paper-badge--${state}`} title={`${kind} due ${prettyDate(dueDate)}`}><i />{label}<small>{prettyDate(dueDate)}</small></span>
}

function AttributionBadge({ state }: { state: 'attributed' | 'missing' }) {
  return <span className={`fleet-attribution-badge fleet-attribution-badge--${state}`}>{state === 'missing' ? <AlertTriangle size={12} /> : <Check size={12} />}{state === 'missing' ? 'Missing · review' : 'Attributed'}</span>
}
