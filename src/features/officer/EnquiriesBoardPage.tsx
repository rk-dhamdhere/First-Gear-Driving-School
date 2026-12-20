import { useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Archive,
  CalendarDays,
  Check,
  ChevronDown,
  Filter,
  Globe2,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  UserRound,
  X,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { mockLearners, mockPackages } from '@/mocks/data'
import { api } from '@/lib/api'
import '@/styles/officer-screens.css'

const stages = [
  { id: 'new', label: 'New' },
  { id: 'day1', label: 'Day 1' },
  { id: 'week1', label: 'Week 1' },
  { id: 'week2', label: 'Week 2' },
  { id: 'trial', label: 'Trial booked' },
  { id: 'enrolled', label: 'Enrolled' },
  { id: 'cold', label: 'Cold/Closed' },
] as const

type StageId = typeof stages[number]['id']
type Source = 'Call' | 'Walk-in' | 'WhatsApp' | 'Website'
type Vehicle = 'Car' | 'Scooter'
type LicenceStatus = 'Have LL' | 'Applied' | 'No LL'

interface Enquiry {
  id: string
  name: string
  phone: string
  vehicle: Vehicle
  licence: LicenceStatus
  pickupTime: string
  location: string
  source: Source
  daysSinceContact: number
  nextFollowUp: string
  stage: StageId
  closeReason?: string
}

const today = new Date()
const localDate = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dateAfter(days: number) {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(`${value}T12:00:00`))
}

const stageForLearner = (index: number): StageId => {
  if (index < 3) return 'new'
  if (index < 5) return 'day1'
  if (index < 7) return 'week1'
  if (index < 10) return 'week2'
  if (index < 16) return 'trial'
  if (index < 34) return 'enrolled'
  return 'cold'
}

const initialEnquiries: Enquiry[] = mockLearners.map((learner, index) => {
  const packageInfo = mockPackages.find((item) => item.id === learner.packageId)
  const contactDays = [0, 1, 2, 4, 6, 8, 11, 14][index % 8]
  const nextDays = [0, 1, 2, 3, 5, 7, -1][index % 7]
  const pickupTimes = ['8:00–10:00 AM', '10:00 AM–12:00 PM', '2:00–4:00 PM', 'Flexible']
  const stage = stageForLearner(index)

  return {
    id: `enquiry-${learner.id}`,
    name: learner.name,
    phone: `+91 90000 ${String(10000 + index).slice(-5)}`,
    vehicle: packageInfo?.vehicle === 'bike' ? 'Scooter' : 'Car',
    licence: learner.learnerLicenceDate ? 'Have LL' : (index % 3 === 0 ? 'Applied' : 'No LL'),
    pickupTime: pickupTimes[index % pickupTimes.length],
    location: learner.area,
    source: (['Call', 'Walk-in', 'WhatsApp'] as const)[index % 3],
    daysSinceContact: contactDays,
    nextFollowUp: dateAfter(nextDays),
    stage,
    closeReason: stage === 'cold' ? ['Not ready yet', 'Could not reach', 'Chose another school'][index % 3] : undefined,
  }
})

const sourceIcon = (source: Source) => source === 'WhatsApp'
  ? MessageCircle
  : source === 'Call'
    ? UserRound
    : source === 'Website'
      ? Globe2
      : MapPin

const knownEnquiryLearners = new Set(initialEnquiries.map((enquiry) => enquiry.id.replace('enquiry-', '')))

function publicEnquiryFromLearner(learner: typeof mockLearners[number], index: number): Enquiry {
  const packageInfo = mockPackages.find((item) => item.id === learner.packageId)
  const stage: StageId = learner.status === 'TRIAL'
    ? 'trial'
    : learner.status === 'ENROLLED'
      ? 'enrolled'
      : learner.status === 'COLD'
        ? 'cold'
        : 'new'
  const licence: LicenceStatus = learner.licenceStatus
    ?? (learner.learnerLicenceDate ? 'Have LL' : 'No LL')
  const displayPhone = learner.phone
    ? `+91 ${learner.phone.slice(-10, -5)} ${learner.phone.slice(-5)}`
    : `+91 90000 ${String(10000 + index).slice(-5)}`
  return {
    id: `enquiry-${learner.id}`,
    name: learner.name,
    phone: displayPhone,
    vehicle: packageInfo?.vehicle === 'bike' ? 'Scooter' : 'Car',
    licence,
    pickupTime: learner.pickupTime ?? 'Flexible',
    location: learner.pickupLocation ?? learner.area,
    source: learner.source === 'website' ? 'Website' : learner.source === 'whatsapp' ? 'WhatsApp' : 'Call',
    daysSinceContact: 0,
    nextFollowUp: dateAfter(1),
    stage,
  }
}

export default function EnquiriesBoardPage() {
  const [enquiries, setEnquiries] = useState(initialEnquiries)
  const learnersQuery = useQuery({ queryKey: ['officer-learners'], queryFn: api.getLearners, staleTime: 30_000 })
  const publicEnquiries = useMemo(
    () => (learnersQuery.data ?? [])
      .filter((learner) => !knownEnquiryLearners.has(learner.id))
      .map((learner, index) => publicEnquiryFromLearner(learner, index)),
    [learnersQuery.data],
  )
  const allEnquiries = useMemo(
    () => [...enquiries, ...publicEnquiries.filter((enquiry) => !enquiries.some((item) => item.id === enquiry.id))],
    [enquiries, publicEnquiries],
  )
  const [search, setSearch] = useState('')
  const [vehicleFilter, setVehicleFilter] = useState('All vehicles')
  const [sourceFilter, setSourceFilter] = useState('All sources')
  const [licenceFilter, setLicenceFilter] = useState('Any LL status')
  const [showArchive, setShowArchive] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [showReasonDialog, setShowReasonDialog] = useState(false)
  const [pendingMove, setPendingMove] = useState<{ id: string; stage: StageId } | null>(null)
  const [closeReason, setCloseReason] = useState('')
  const [formError, setFormError] = useState('')
  const [newEnquiry, setNewEnquiry] = useState({
    name: '',
    phone: '',
    vehicle: 'Car' as Vehicle,
    licence: 'No LL' as LicenceStatus,
    pickupTime: '',
    location: '',
    source: 'Call' as Source,
  })

  const visibleEnquiries = useMemo(() => allEnquiries.filter((enquiry) => {
    const matchesSearch = `${enquiry.name} ${enquiry.phone} ${enquiry.location}`.toLowerCase().includes(search.toLowerCase())
    return matchesSearch
      && (vehicleFilter === 'All vehicles' || enquiry.vehicle === vehicleFilter)
      && (sourceFilter === 'All sources' || enquiry.source === sourceFilter)
      && (licenceFilter === 'Any LL status' || enquiry.licence === licenceFilter)
      && (showArchive || enquiry.stage !== 'cold')
  }), [allEnquiries, licenceFilter, search, showArchive, sourceFilter, vehicleFilter])

  const archiveCount = allEnquiries.filter((enquiry) => enquiry.stage === 'cold').length

  function moveEnquiry(id: string, stage: StageId, reason?: string) {
    const dynamicEnquiry = publicEnquiries.find((enquiry) => enquiry.id === id)
    setEnquiries((current) => {
      if (current.some((enquiry) => enquiry.id === id)) {
        return current.map((enquiry) => enquiry.id === id
          ? { ...enquiry, stage, closeReason: stage === 'cold' ? reason : undefined }
          : enquiry)
      }
      return dynamicEnquiry
        ? [...current, { ...dynamicEnquiry, stage, closeReason: stage === 'cold' ? reason : undefined }]
        : current
    })
  }

  function handleDrop(event: DragEvent<HTMLElement>, stage: StageId) {
    event.preventDefault()
    const id = event.dataTransfer.getData('text/enquiry-id')
    if (!id) return
    if (stage === 'cold') {
      setPendingMove({ id, stage })
      setCloseReason('')
      setShowReasonDialog(true)
      return
    }
    moveEnquiry(id, stage)
  }

  function confirmClose() {
    if (!pendingMove || !closeReason.trim()) return
    moveEnquiry(pendingMove.id, pendingMove.stage, closeReason.trim())
    setShowReasonDialog(false)
    setPendingMove(null)
  }

  function addEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = newEnquiry.phone.replace(/\D/g, '')
    if (phone.length < 10) {
      setFormError('Enter a valid 10-digit phone number.')
      return
    }
    const enquiry: Enquiry = {
      ...newEnquiry,
      id: `enquiry-${Date.now()}`,
      phone: `+91 ${phone.slice(-10)}`,
      daysSinceContact: 0,
      nextFollowUp: dateAfter(1),
      stage: 'new',
    }
    setEnquiries((current) => [enquiry, ...current])
    setNewEnquiry({ name: '', phone: '', vehicle: 'Car', licence: 'No LL', pickupTime: '', location: '', source: 'Call' })
    setFormError('')
    setShowAddForm(false)
  }

  return (
    <div className="role-page enquiry-page">
      <PageHeader
        actions={<button className="enquiry-primary-button" onClick={() => setShowAddForm(true)} type="button"><Plus aria-hidden="true" size={16} />Add enquiry</button>}
        description="Track new enquiries, follow-ups, trials, and enrolments."
        eyebrow="Officer workspace"
        title="Enquiries"
      />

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
            <span className="sr-only">Source filter</span>
            <select onChange={(event) => setSourceFilter(event.target.value)} value={sourceFilter}>
              <option>All sources</option><option>Call</option><option>Walk-in</option><option>WhatsApp</option><option>Website</option>
            </select><ChevronDown aria-hidden="true" size={14} />
          </label>
          <label>
            <span className="sr-only">Learner licence filter</span>
            <select onChange={(event) => setLicenceFilter(event.target.value)} value={licenceFilter}>
              <option>Any LL status</option><option>Have LL</option><option>Applied</option><option>No LL</option>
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

      <div aria-label="Enquiry pipeline" className="enquiry-board">
        {stages.filter((stage) => stage.id !== 'cold').map((stage) => {
          const cards = visibleEnquiries.filter((enquiry) => enquiry.stage === stage.id)
          return (
            <section
              aria-label={`${stage.label}, ${cards.length} enquiries`}
              className="enquiry-column"
              key={stage.id}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => handleDrop(event, stage.id)}
            >
              <header className="enquiry-column-header">
                <h2>{stage.label}</h2><span>{cards.length}</span>
              </header>
              <div className="enquiry-card-list">
                {cards.length ? cards.map((enquiry) => {
                  const SourceIcon = sourceIcon(enquiry.source)
                  return (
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
                        <div className="enquiry-card-identity"><h3>{enquiry.name}</h3><span>{enquiry.phone}</span></div>
                        {(stage.id === 'trial' || stage.id === 'enrolled') && <span className="enquiry-paused-tag"><span />Automation paused</span>}
                      </div>
                      <div className="enquiry-card-details">
                        <span>{enquiry.vehicle}</span>
                        <span className={enquiry.nextFollowUp < localDate(today) ? 'is-overdue' : ''}><CalendarDays aria-hidden="true" size={14} />{displayDate(enquiry.nextFollowUp)}</span>
                        <span><SourceIcon aria-hidden="true" size={14} />{enquiry.source}</span>
                      </div>
                      <footer className="enquiry-card-footer">
                        <span>{enquiry.daysSinceContact === 0 ? 'Contacted today' : `${enquiry.daysSinceContact}d since contact`}</span>
                        <button className="enquiry-close-button" onClick={() => { setPendingMove({ id: enquiry.id, stage: 'cold' }); setCloseReason(''); setShowReasonDialog(true) }} type="button">Close</button>
                      </footer>
                    </article>
                  )
                }) : (
                  <div className="enquiry-empty-column">{search ? 'No matching enquiries' : 'Drop an enquiry here'}</div>
                )}
              </div>
            </section>
          )
        })}
      </div>

      {showArchive && (
        <section aria-labelledby="enquiry-archive-title" className="enquiry-archive-panel">
          <header className="enquiry-archive-heading">
            <div><h2 id="enquiry-archive-title">Cold/Closed archive</h2><p>{visibleEnquiries.filter((item) => item.stage === 'cold').length} archived enquiries</p></div>
          </header>
          <div className="enquiry-archive-table-scroll">
            <table className="enquiry-archive-table">
              <thead><tr><th>Learner</th><th>Phone</th><th>Vehicle</th><th>Source</th><th>Next follow-up</th><th>Reason</th><th>Action</th></tr></thead>
              <tbody>
                {visibleEnquiries.filter((item) => item.stage === 'cold').map((enquiry) => (
                  <tr key={enquiry.id}>
                    <td>{enquiry.name}</td>
                    <td>{enquiry.phone}</td>
                    <td>{enquiry.vehicle}</td>
                    <td>{enquiry.source}</td>
                    <td className={enquiry.nextFollowUp < localDate(today) ? 'is-overdue' : ''}>{displayDate(enquiry.nextFollowUp)}</td>
                    <td>{enquiry.closeReason}</td>
                    <td><button className="enquiry-reopen-button" onClick={() => moveEnquiry(enquiry.id, 'new')} type="button"><Check aria-hidden="true" size={14} />Reopen</button></td>
                  </tr>
                ))}
                {!visibleEnquiries.some((item) => item.stage === 'cold') && (
                  <tr><td className="enquiry-archive-empty-cell" colSpan={7}>No closed enquiries match these filters. <button onClick={() => { setSearch(''); setVehicleFilter('All vehicles'); setSourceFilter('All sources'); setLicenceFilter('Any LL status') }} type="button">Clear filters</button></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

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
              {formError && <p className="enquiry-form-error" role="alert">{formError}</p>}
              <div className="enquiry-form-row">
                <label>Vehicle<select onChange={(event) => setNewEnquiry({ ...newEnquiry, vehicle: event.target.value as Vehicle })} value={newEnquiry.vehicle}><option>Car</option><option>Scooter</option></select></label>
                <label>LL status<select onChange={(event) => setNewEnquiry({ ...newEnquiry, licence: event.target.value as LicenceStatus })} value={newEnquiry.licence}><option>No LL</option><option>Applied</option><option>Have LL</option></select></label>
              </div>
              <label>Preferred pick-up time<input onChange={(event) => setNewEnquiry({ ...newEnquiry, pickupTime: event.target.value })} placeholder="e.g. 8–10 AM" required value={newEnquiry.pickupTime} /></label>
              <label>Pick-up location<input onChange={(event) => setNewEnquiry({ ...newEnquiry, location: event.target.value })} placeholder="Area or landmark" required value={newEnquiry.location} /></label>
              <label>Source<select onChange={(event) => setNewEnquiry({ ...newEnquiry, source: event.target.value as Source })} value={newEnquiry.source}><option>Call</option><option>Walk-in</option><option>WhatsApp</option></select></label>
              <div className="enquiry-form-actions">
                <button className="enquiry-secondary-button" onClick={() => setShowAddForm(false)} type="button">Cancel</button>
                <button className="enquiry-primary-button" type="submit"><Plus aria-hidden="true" size={16} /> Save enquiry</button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {showReasonDialog && (
        <div className="enquiry-overlay enquiry-overlay--center" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowReasonDialog(false) }}>
          <section aria-labelledby="close-reason-title" aria-modal="true" className="enquiry-reason-dialog" role="dialog">
            <header><span className="enquiry-reason-icon"><Archive aria-hidden="true" size={18} /></span><button aria-label="Close dialog" className="enquiry-icon-button" onClick={() => setShowReasonDialog(false)} type="button"><X size={18} /></button></header>
            <h2 id="close-reason-title">Move to Cold/Closed?</h2>
            <p>Add a short reason so the team has context if this learner gets back in touch.</p>
            <label htmlFor="close-reason">Reason</label>
            <textarea autoFocus id="close-reason" onChange={(event) => setCloseReason(event.target.value)} placeholder="e.g. Not ready this month" value={closeReason} />
            <div className="enquiry-form-actions">
              <button className="enquiry-secondary-button" onClick={() => setShowReasonDialog(false)} type="button">Cancel</button>
              <button className="enquiry-primary-button" disabled={!closeReason.trim()} onClick={confirmClose} type="button">Close enquiry</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
