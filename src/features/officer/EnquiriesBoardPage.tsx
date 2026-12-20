import { useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Archive,
  CalendarDays,
  CarFront,
  Check,
  ChevronDown,
  Filter,
  MapPin,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { ErrorState } from '@/components/shared/ErrorState'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'
import { api, type LearnerInput } from '@/lib/api'
import { prettyDate, schoolDate } from '@/lib/time'
import type { Learner, LearnerStatus, VehicleType } from '@/types/domain'

const stages = [
  { id: 'new', label: 'New Enquiry' },
  { id: 'day1', label: 'Follow-up Day 1' },
  { id: 'week1', label: 'Follow-up Week 1' },
  { id: 'week2', label: 'Follow-up Week 2' },
  { id: 'trial', label: 'Trial Booked' },
  { id: 'enrolled', label: 'Enrolled' },
  { id: 'cold', label: 'Cold/Closed' },
] as const

type StageId = typeof stages[number]['id']
// The server only knows the status. Open enquiries move along the follow-up columns by age,
// which is when the automatic follow-ups go out.
const statusForStage: Record<StageId, LearnerStatus> = {
  new: 'ENQUIRY', day1: 'ENQUIRY', week1: 'ENQUIRY', week2: 'ENQUIRY', trial: 'TRIAL', enrolled: 'ENROLLED', cold: 'COLD_CLOSED',
}

function ageInDays({ createdAt }: Learner) {
  return Math.round((Date.parse(schoolDate()) - Date.parse(createdAt)) / 86_400_000)
}

function stageOf(learner: Learner): StageId {
  if (learner.status === 'TRIAL') return 'trial'
  if (learner.status === 'ENROLLED') return 'enrolled'
  if (learner.status === 'COLD_CLOSED') return 'cold'
  const age = ageInDays(learner)
  return age < 1 ? 'new' : age < 7 ? 'day1' : age < 14 ? 'week1' : 'week2'
}

const vehicleLabel = (vehicle: VehicleType | null) => vehicle === 'SCOOTER' ? 'Scooter' : vehicle === 'CAR' ? 'Car' : 'Not chosen'
const licenceLabel = (hasLicence: boolean | null) => hasLicence === null ? 'LL not asked' : hasLicence ? 'Have LL' : 'No LL'
const emptyEnquiry = { name: '', phone: '', vehicle: 'CAR' as VehicleType, licence: '', location: '', wantsWoman: false }

export default function EnquiriesBoardPage() {
  const learnersQuery = useQuery({ queryKey: ['learners'], queryFn: api.getLearners })
  const enquiries = useMemo(() => (learnersQuery.data ?? []).map((learner) => ({
    ...learner, stage: stageOf(learner), vehicleName: vehicleLabel(learner.vehicle), licence: licenceLabel(learner.hasLicence), age: ageInDays(learner),
  })), [learnersQuery.data])
  const [search, setSearch] = useState('')
  const [vehicleFilter, setVehicleFilter] = useState('All vehicles')
  const [licenceFilter, setLicenceFilter] = useState('Any LL status')
  const [showArchive, setShowArchive] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [pendingClose, setPendingClose] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [newEnquiry, setNewEnquiry] = useState(emptyEnquiry)
  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LearnerStatus }) => api.updateLearner(id, { status }),
    onSettled: () => setPendingClose(null),
  })
  const add = useMutation({
    mutationFn: (body: LearnerInput) => api.createLearner(body),
    onSuccess: () => { setNewEnquiry(emptyEnquiry); setShowAddForm(false) },
  })

  const visibleEnquiries = useMemo(() => enquiries.filter((enquiry) => {
    const matchesSearch = `${enquiry.name} ${enquiry.phone} ${enquiry.area}`.toLowerCase().includes(search.toLowerCase())
    return matchesSearch
      && (vehicleFilter === 'All vehicles' || enquiry.vehicleName === vehicleFilter)
      && (licenceFilter === 'Any LL status' || enquiry.licence === licenceFilter)
      && (showArchive || enquiry.stage !== 'cold')
  }), [enquiries, licenceFilter, search, showArchive, vehicleFilter])

  const archiveCount = enquiries.filter((enquiry) => enquiry.stage === 'cold').length

  function handleDrop(event: DragEvent<HTMLElement>, stage: StageId) {
    event.preventDefault()
    const learner = enquiries.find((item) => item.id === event.dataTransfer.getData('text/enquiry-id'))
    const status = statusForStage[stage]
    if (!learner || learner.status === status) return
    if (status === 'COLD_CLOSED') setPendingClose(learner.id)
    else move.mutate({ id: learner.id, status })
  }

  function addEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = newEnquiry.phone.replace(/\D/g, '')
    if (phone.length < 10) {
      setFormError('Enter a valid 10-digit phone number.')
      return
    }
    add.mutate({
      full_name: newEnquiry.name.trim(),
      phone: `+91${phone.slice(-10)}`,
      vehicle_pref: newEnquiry.vehicle,
      has_learner_licence: newEnquiry.licence === '' ? null : newEnquiry.licence === 'yes',
      pickup_location: newEnquiry.location.trim() || null,
      wants_woman_instructor: newEnquiry.wantsWoman,
    })
  }

  return (
    <div className="role-page enquiry-page">
      <header className="enquiry-heading">
        <div>
          <p className="role-eyebrow">Officer workspace · Pune</p>
          <h1>Enquiries</h1>
          <p>Keep every learner moving from first hello to first lesson.</p>
        </div>
        <button className="enquiry-primary-button" onClick={() => setShowAddForm(true)} type="button">
          <Plus aria-hidden="true" size={17} /> Add enquiry
        </button>
      </header>

      <div className="enquiry-toolbar">
        <label className="enquiry-search">
          <Search aria-hidden="true" size={17} />
          <input aria-label="Search enquiries" onChange={(event) => setSearch(event.target.value)} placeholder="Search name, phone or area" value={search} />
        </label>
        <div className="enquiry-filters">
          <span className="enquiry-filter-icon"><Filter aria-hidden="true" size={15} /> Filter</span>
          <label>
            <span className="sr-only">Vehicle filter</span>
            <select onChange={(event) => setVehicleFilter(event.target.value)} value={vehicleFilter}>
              <option>All vehicles</option><option>Car</option><option>Scooter</option>
            </select><ChevronDown aria-hidden="true" size={14} />
          </label>
          <label>
            <span className="sr-only">Learner licence filter</span>
            <select onChange={(event) => setLicenceFilter(event.target.value)} value={licenceFilter}>
              <option>Any LL status</option><option>Have LL</option><option>No LL</option><option>LL not asked</option>
            </select><ChevronDown aria-hidden="true" size={14} />
          </label>
        </div>
        <button
          aria-pressed={showArchive}
          className={`enquiry-archive-toggle${showArchive ? ' is-active' : ''}`}
          onClick={() => setShowArchive((visible) => !visible)}
          type="button"
        >
          <Archive aria-hidden="true" size={16} />
          {showArchive ? 'Hide archive' : 'Show archive'}
          <span>{archiveCount}</span>
        </button>
      </div>

      {move.error && <p className="enquiry-form-error" role="alert">{move.error.message}</p>}
      {learnersQuery.isPending && <LoadingSkeleton lines={4} />}
      {learnersQuery.error && <ErrorState description={learnersQuery.error.message} onRetry={() => { void learnersQuery.refetch() }} title="Could not load enquiries" />}
      <div aria-label="Enquiry pipeline" className="enquiry-board">
        {stages.map((stage) => {
          const cards = visibleEnquiries.filter((enquiry) => enquiry.stage === stage.id)
          return (
            <section
              aria-label={`${stage.label}, ${cards.length} enquiries`}
              className={`enquiry-column${stage.id === 'cold' ? ' enquiry-column--archive' : ''}`}
              key={stage.id}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => handleDrop(event, stage.id)}
            >
              <header className="enquiry-column-header">
                <h2>{stage.label}</h2><span>{cards.length}</span>
              </header>
              <div className="enquiry-card-list">
                {stage.id === 'cold' && !showArchive ? (
                  <div className="enquiry-archive-empty">
                    <Archive aria-hidden="true" size={20} />
                    <p>Closed enquiries are tucked away.</p>
                    <button onClick={() => setShowArchive(true)} type="button">View archive</button>
                  </div>
                ) : cards.length ? cards.map((enquiry) => (
                    <article
                      aria-label={`${enquiry.name}, ${stage.label}`}
                      className="enquiry-card"
                      draggable
                      key={enquiry.id}
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/enquiry-id', enquiry.id)
                        event.dataTransfer.effectAllowed = 'move'
                      }}
                    >
                      <div className="enquiry-card-top">
                        <div className="enquiry-avatar" aria-hidden="true">{enquiry.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</div>
                        <div className="enquiry-card-identity"><h3>{enquiry.name}</h3><span>{enquiry.phone}</span></div>
                        {stage.id === 'cold' && (
                          <button
                            aria-label={`Reopen ${enquiry.name}`}
                            className="enquiry-reopen-button"
                            disabled={move.isPending}
                            onClick={() => move.mutate({ id: enquiry.id, status: 'ENQUIRY' })}
                            title="Reopen enquiry"
                            type="button"
                          ><Check aria-hidden="true" size={14} /> Reopen</button>
                        )}
                      </div>
                      <div className="enquiry-card-tags">
                        <span className={`enquiry-vehicle-tag enquiry-vehicle-tag--${enquiry.vehicle === 'SCOOTER' ? 'scooter' : 'car'}`}><CarFront aria-hidden="true" size={13} />{enquiry.vehicleName}</span>
                        <span className={`enquiry-ll-tag${enquiry.licence === 'Have LL' ? ' has-licence' : ''}`}>{enquiry.licence}</span>
                        {(stage.id === 'trial' || stage.id === 'enrolled') && <span className="enquiry-paused-tag"><span />Automation paused</span>}
                      </div>
                      <div className="enquiry-card-details">
                        <span><MapPin aria-hidden="true" size={14} />{enquiry.area}</span>
                      </div>
                      <footer className="enquiry-card-footer">
                        <span>{enquiry.age < 1 ? 'Enquired today' : `${enquiry.age}d since enquiry`}</span>
                        <span><CalendarDays aria-hidden="true" size={13} />{prettyDate(enquiry.createdAt, { day: 'numeric', month: 'short' })}</span>
                      </footer>
                    </article>
                )) : (
                  <div className="enquiry-empty-column">{search ? 'No matching enquiries' : 'Drop an enquiry here'}</div>
                )}
              </div>
            </section>
          )
        })}
      </div>

      {showAddForm && (
        <div className="enquiry-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAddForm(false) }}>
          <aside aria-labelledby="add-enquiry-title" aria-modal="true" className="enquiry-drawer" role="dialog">
            <header className="enquiry-drawer-header">
              <div><p className="role-eyebrow">New lead</p><h2 id="add-enquiry-title">Add enquiry</h2></div>
              <button aria-label="Close form" className="enquiry-icon-button" onClick={() => setShowAddForm(false)} type="button"><X size={19} /></button>
            </header>
            <form className="enquiry-form" onSubmit={addEnquiry}>
              <label>Name<input autoFocus onChange={(event) => setNewEnquiry({ ...newEnquiry, name: event.target.value })} required value={newEnquiry.name} /></label>
              <label>Phone<input autoComplete="tel" inputMode="tel" onChange={(event) => { setNewEnquiry({ ...newEnquiry, phone: event.target.value }); setFormError('') }} placeholder="10-digit number" required value={newEnquiry.phone} /></label>
              {(formError || add.error) && <p className="enquiry-form-error" role="alert">{formError || add.error?.message}</p>}
              <div className="enquiry-form-row">
                <label>Vehicle<select onChange={(event) => setNewEnquiry({ ...newEnquiry, vehicle: event.target.value as VehicleType })} value={newEnquiry.vehicle}><option value="CAR">Car</option><option value="SCOOTER">Scooter</option></select></label>
                <label>LL status<select onChange={(event) => setNewEnquiry({ ...newEnquiry, licence: event.target.value })} value={newEnquiry.licence}><option value="">Not asked</option><option value="no">No LL</option><option value="yes">Have LL</option></select></label>
              </div>
              <label>Pick-up location<input onChange={(event) => setNewEnquiry({ ...newEnquiry, location: event.target.value })} placeholder="Area or landmark" value={newEnquiry.location} /></label>
              <label><input checked={newEnquiry.wantsWoman} onChange={(event) => setNewEnquiry({ ...newEnquiry, wantsWoman: event.target.checked })} type="checkbox" /> Wants a woman instructor</label>
              <div className="enquiry-form-actions">
                <button className="enquiry-secondary-button" onClick={() => setShowAddForm(false)} type="button">Cancel</button>
                <button className="enquiry-primary-button" disabled={add.isPending} type="submit"><Plus aria-hidden="true" size={16} /> Save enquiry</button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {pendingClose && (
        <div className="enquiry-overlay enquiry-overlay--center" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingClose(null) }}>
          <section aria-labelledby="close-reason-title" aria-modal="true" className="enquiry-reason-dialog" role="dialog">
            <header><span className="enquiry-reason-icon"><Archive aria-hidden="true" size={18} /></span><button aria-label="Close dialog" className="enquiry-icon-button" onClick={() => setPendingClose(null)} type="button"><X size={18} /></button></header>
            <h2 id="close-reason-title">Move to Cold/Closed?</h2>
            <p>Automatic follow-ups stop. You can reopen the enquiry from the archive.</p>
            <div className="enquiry-form-actions">
              <button className="enquiry-secondary-button" onClick={() => setPendingClose(null)} type="button">Cancel</button>
              <button className="enquiry-primary-button" disabled={move.isPending} onClick={() => move.mutate({ id: pendingClose, status: 'COLD_CLOSED' })} type="button">Close enquiry</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
