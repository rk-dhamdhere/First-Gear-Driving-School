import { useMemo, useState, type CSSProperties } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import type { EventInput } from '@fullcalendar/core'
import {
  CalendarDays,
  CalendarRange,
  Car,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  MonitorPlay,
  Pencil,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { BookLessonForm, type BookingSeed } from '@/features/officer/BookLessonForm'
import { ConflictBanner } from '@/components/shared/ConflictBanner'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'
import { PageHeader } from '@/components/shared/PageHeader'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { api, isLesson } from '@/lib/api'
import { ApiError, errorText } from '@/lib/http'
import { addDays, mondayOf, prettyDate, prettyDateTime, prettyTime, schoolDate, schoolTime, toInstant, weekday } from '@/lib/time'
import type { Booking, Instructor, Learner, LessonStatus, ShiftType, Slot, VehicleType } from '@/types/domain'
import '@/styles/officer-calendar.css'
import '@/styles/officer-screens.css'

type ResourceMode = 'vehicles' | 'instructors' | 'simulators'
type Conflict = { message: string; bookingId: string; alternatives: Slot[] }

const pad = (value: number) => String(value).padStart(2, '0')
// FullCalendar works with local Date objects, which here stand for school time.
const formatDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const formatTime = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`
const schoolStamp = (at: string | Date) => `${schoolDate(at)}T${schoolTime(at)}:00`
const monthOf = (date: string) => new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, 1)

const kindLabels = { LESSON: 'Lesson', SIMULATOR: 'Simulator session', RTO_DUTY: 'RTO duty', MAINTENANCE: 'Maintenance', INSTRUCTOR_OFF: 'Instructor off' }
const kindClasses = { LESSON: '', SIMULATOR: 'calendar-event--simulator-booked', RTO_DUTY: 'calendar-event--rto', MAINTENANCE: 'calendar-event--maintenance', INSTRUCTOR_OFF: 'calendar-event--maintenance' }
const shiftLabels: Record<ShiftType, string> = { MORNING: 'Morning', EVENING: 'Evening', SPLIT: 'Split' }

const resourceOf = (booking: Booking, mode: ResourceMode) =>
  mode === 'vehicles' ? booking.vehicleId : mode === 'instructors' ? booking.instructorId : booking.simulatorId

// Resource columns need a paid FullCalendar licence. So each vehicle gets its own "day" of the free
// grid: column 0 is the selected date, column 1 the day after, and so on. Only the time is real.
const columnOf = (day: string, selectedDate: string) => Math.round((Date.parse(day) - Date.parse(selectedDate)) / 86_400_000)

function toEvents(booking: Booking, mode: ResourceMode, learners: Learner[], vehicles: { id: string; type: VehicleType }[], columnDays: Map<string, string>): EventInput[] {
  const columnDay = columnDays.get(resourceOf(booking, mode) ?? '')
  if (!columnDay) return []
  const stamp = (at: string | Date) => `${columnDay}T${schoolTime(at)}:00`
  const lesson = isLesson(booking) ? booking : null
  const event: EventInput = {
    id: booking.id, start: stamp(booking.startAt), end: stamp(booking.endAt),
    title: lesson ? learners.find((item) => item.id === lesson.learnerId)?.name ?? 'Learner' : kindLabels[booking.kind],
    editable: lesson?.status === 'BOOKED',
    classNames: lesson
      ? [`calendar-event--vehicle-${vehicles.find((item) => item.id === lesson.vehicleId)?.type.toLowerCase()}`, `calendar-event--${lesson.pickupMode.toLowerCase()}`, `calendar-event--status-${lesson.status.toLowerCase()}`]
      : [kindClasses[booking.kind]],
    extendedProps: { bookingId: booking.id },
  }
  if (!booking.bufferMinutes) return [event]
  return [event, {
    id: `${booking.id}-buffer`, title: `${booking.bufferMinutes} min turnaround`, editable: false,
    start: stamp(booking.endAt), end: stamp(new Date(Date.parse(booking.endAt) + booking.bufferMinutes * 60_000)),
    classNames: ['calendar-event--buffer'],
  }]
}

function MiniMonth({
  date,
  month,
  onDateChange,
  onMonthChange,
}: {
  date: string
  month: Date
  onDateChange: (date: string) => void
  onMonthChange: (date: Date) => void
}) {
  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1)
    const offset = (first.getDay() + 6) % 7
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(first)
      day.setDate(first.getDate() - offset + index)
      return day
    })
  }, [month])

  return (
    <aside className="calendar-mini-month" aria-label="Mini calendar">
      <div className="calendar-mini-month__heading">
        <strong>{month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</strong>
        <div>
          <button type="button" aria-label="Previous month" onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
          <button type="button" aria-label="Next month" onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="calendar-mini-month__grid calendar-mini-month__weekdays">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}
      </div>
      <div className="calendar-mini-month__grid">
        {days.map((day) => {
          const value = formatDate(day)
          return (
            <button
              type="button"
              key={value}
              aria-label={day.toLocaleDateString('en-IN', { dateStyle: 'full' })}
              aria-pressed={value === date}
              className={[
                'calendar-mini-month__day',
                day.getMonth() !== month.getMonth() ? 'is-outside' : '',
                value === date ? 'is-selected' : '',
                value === schoolDate() ? 'is-today' : '',
              ].filter(Boolean).join(' ')}
              onClick={() => {
                onDateChange(value)
                if (day.getMonth() !== month.getMonth()) onMonthChange(new Date(day.getFullYear(), day.getMonth(), 1))
              }}
            >
              {day.getDate()}
            </button>
          )
        })}
      </div>
    </aside>
  )
}

function ShiftEditorDialog({ instructor, date, onClose }: { instructor: Instructor; date: string; onClose: () => void }) {
  const [shiftType, setShiftType] = useState(instructor.shiftType)
  const [offDays, setOffDays] = useState(instructor.weeklyOffDays)
  const saveWeek = useMutation({ mutationFn: () => api.setShift(instructor.id, shiftType, offDays), onSuccess: onClose })
  const blockDay = useMutation({
    mutationFn: () => api.blockResource({
      reservation_type: 'INSTRUCTOR_OFF', instructor_id: instructor.id, start_at: toInstant(date, '06:00'), end_at: toInstant(date, '20:00'),
    }),
    onSuccess: onClose,
  })
  const error = saveWeek.error ?? blockDay.error
  const isPending = saveWeek.isPending || blockDay.isPending

  return (
    <section className="calendar-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <form className="calendar-shift-dialog" role="dialog" aria-modal="true" aria-labelledby="shift-editor-title" onSubmit={(event) => { event.preventDefault(); saveWeek.mutate() }}>
        <header className="calendar-dialog-header">
          <div><p className="calendar-dialog-eyebrow">Every week</p><h2 id="shift-editor-title">{instructor.name}</h2></div>
          <button type="button" className="calendar-dialog-close" aria-label="Close shift editor" onClick={onClose}><X size={18} /></button>
        </header>
        <label className="calendar-form-field">Shift
          <select value={shiftType} onChange={(event) => setShiftType(event.target.value as ShiftType)}>
            {Object.entries(shiftLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <fieldset className="calendar-choice-group">
          <legend>Weekly off days</legend>
          <div className="calendar-choice-grid">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, index) => (
            <label className="calendar-choice-card" key={label}>
              <input type="checkbox" checked={offDays.includes(index + 1)} onChange={(event) => setOffDays(event.target.checked ? [...offDays, index + 1].sort() : offDays.filter((day) => day !== index + 1))} />
              <span>{label}</span>
            </label>
          ))}</div>
        </fieldset>
        {error && <p className="calendar-dialog-error" role="alert">{error.message}</p>}
        <footer className="calendar-dialog-actions">
          <button type="button" className="calendar-secondary-button" disabled={isPending} onClick={() => blockDay.mutate()}>Off only on {prettyDate(date, { day: 'numeric', month: 'short' })}</button>
          <button type="submit" className="calendar-primary-button" disabled={isPending}><Pencil size={15} /> Save weekly shift</button>
        </footer>
      </form>
    </section>
  )
}

function ShiftsPanel({ instructors }: { instructors: Instructor[] }) {
  const [weekStart, setWeekStart] = useState(() => mondayOf(schoolDate()))
  const [editor, setEditor] = useState<{ instructor: Instructor; date: string } | null>(null)
  const weekDates = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const bookings = useQuery({ queryKey: ['bookings', weekStart, weekDates[6]], queryFn: () => api.getBookings(weekStart, weekDates[6]) })
  const isBlocked = (instructorId: string, date: string) => bookings.data?.some((item) =>
    item.kind === 'INSTRUCTOR_OFF' && item.instructorId === instructorId && item.date === date)

  return (
    <section className="calendar-shifts-page">
      <header className="calendar-shifts-heading">
        <div>
          <p className="calendar-dialog-eyebrow">Team availability</p>
          <h2>Shifts</h2>
          <p>Lessons can only be booked inside an instructor’s shift. RTO duty is booked per learner on the RTO page.</p>
        </div>
        <div className="calendar-week-navigation">
          <button type="button" aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))}><ChevronLeft size={17} /></button>
          <button type="button" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}><ChevronRight size={17} /></button>
          <strong>{prettyDate(weekStart, { day: 'numeric', month: 'short' })} – {prettyDate(weekDates[6])}</strong>
        </div>
      </header>
      {bookings.error && <p className="calendar-dialog-error" role="alert">{bookings.error.message}</p>}
      <section className="calendar-shift-card calendar-weekly-grid-card">
        <header className="calendar-shift-card-heading">
          <div className="calendar-shift-card-icon calendar-shift-card-icon--green"><Users size={17} /></div>
          <div><h3>Instructor weekly grid</h3><p>Tap a day to change the weekly shift, or to take one day off.</p></div>
        </header>
        <div className="calendar-week-grid-scroll">
          <table className="calendar-week-grid">
            <thead><tr>
              <th scope="col">Instructor</th>
              {weekDates.map((date) => <th scope="col" key={date}><span>{prettyDate(date, { weekday: 'short' })}</span><small>{prettyDate(date, { day: 'numeric', month: 'short' })}</small></th>)}
            </tr></thead>
            <tbody>{instructors.map((instructor) => (
              <tr key={instructor.id}>
                <th scope="row"><strong>{instructor.name}</strong></th>
                {weekDates.map((date) => {
                  const label = isBlocked(instructor.id, date) ? 'Day off' : instructor.weeklyOffDays.includes(weekday(date)) ? 'Off' : shiftLabels[instructor.shiftType]
                  const isOff = label === 'Day off' || label === 'Off'
                  return <td key={date}>
                    <button type="button" className={`calendar-shift-cell ${isOff ? 'is-off' : ''}`} aria-label={`${instructor.name}, ${prettyDate(date)}, ${label}`} onClick={() => setEditor({ instructor, date })}>
                      <span className={isOff ? 'calendar-shift-off' : 'calendar-shift-time'}>{label}</span>
                      <small><Pencil size={10} /> Edit</small>
                    </button>
                  </td>
                })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
      {editor && <ShiftEditorDialog date={editor.date} instructor={editor.instructor} key={editor.instructor.id} onClose={() => setEditor(null)} />}
    </section>
  )
}

function OfficerCalendarPage() {
  const setup = useQuery({
    queryKey: ['officer-calendar-setup'],
    queryFn: async () => {
      const [learners, vehicles, instructors, simulators] = await Promise.all([api.getLearners(), api.getVehicles(), api.getInstructors(), api.getSimulators()])
      return { learners, vehicles, instructors, simulators }
    },
  })
  const [selectedDate, setSelectedDate] = useState(() => schoolDate())
  const [month, setMonth] = useState(() => monthOf(schoolDate()))
  const bookingsQuery = useQuery({
    queryKey: ['bookings', selectedDate, selectedDate], queryFn: () => api.getBookings(selectedDate, selectedDate), refetchInterval: 60_000,
  })
  const [activeTab, setActiveTab] = useState<'calendar' | 'shifts'>('calendar')
  const [resourceMode, setResourceMode] = useState<ResourceMode>('vehicles')
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<'all' | VehicleType>('all')
  const [lessonStatusFilter, setLessonStatusFilter] = useState<'all' | LessonStatus>('all')
  const [womenOnly, setWomenOnly] = useState(false)
  const [shift, setShift] = useState<'all' | 'morning' | 'afternoon' | 'evening'>('all')
  const [bookingSeed, setBookingSeed] = useState<BookingSeed | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [notice, setNotice] = useState('')
  const move = useMutation({
    mutationFn: ({ id, ...body }: { id: string; start_at: string; vehicle_id?: string; instructor_id?: string }) => api.reschedule(id, body),
    onSuccess: (_, { start_at }) => { setConflict(null); setNotice(`Lesson moved to ${prettyDateTime(start_at)}.`) },
    onError: (error, { id }) => {
      setNotice('')
      setConflict({ message: errorText(error), bookingId: id, alternatives: error instanceof ApiError ? error.alternatives : [] })
    },
  })

  const { data } = setup
  const bookings = useMemo(() => bookingsQuery.data ?? [], [bookingsQuery.data])
  const vehicleIds = useMemo(() => new Set(data?.vehicles.filter((item) => vehicleTypeFilter === 'all' || item.type === vehicleTypeFilter).map((item) => item.id)), [data, vehicleTypeFilter])
  const womenIds = useMemo(() => new Set(data?.instructors.filter((item) => item.gender === 'FEMALE').map((item) => item.id)), [data])
  const visible = useMemo(() => bookings.filter((booking) => {
    if (resourceMode === 'simulators') return booking.kind === 'SIMULATOR'
    if (booking.vehicleId && !vehicleIds.has(booking.vehicleId)) return false
    if (!isLesson(booking)) return true
    if (lessonStatusFilter !== 'all' && booking.status !== lessonStatusFilter) return false
    if (womenOnly && !womenIds.has(booking.instructorId ?? '')) return false
    return shift === 'all' || shift === (booking.startTime < '12:00' ? 'morning' : booking.startTime < '17:00' ? 'afternoon' : 'evening')
  }), [bookings, resourceMode, vehicleIds, womenIds, lessonStatusFilter, womenOnly, shift])
  const resources = useMemo(() => {
    const rows = resourceMode === 'simulators' ? data?.simulators
      : resourceMode === 'instructors' ? data?.instructors.filter((item) => !womenOnly || womenIds.has(item.id))
        : data?.vehicles.filter((item) => vehicleIds.has(item.id))
    return (rows ?? []).map(({ id, name }) => ({ id, title: name })).sort((left, right) => left.title.localeCompare(right.title, 'en', { numeric: true }))
  }, [data, resourceMode, vehicleIds, womenIds, womenOnly])
  const events = useMemo(() => {
    const columnDays = new Map(resources.map(({ id }, index) => [id, addDays(selectedDate, index)]))
    return visible.flatMap((booking) => toEvents(booking, resourceMode, data?.learners ?? [], data?.vehicles ?? [], columnDays))
  }, [visible, resourceMode, data, resources, selectedDate])
  const resourceAt = (day: Date) => resources[columnOf(formatDate(day), selectedDate)]

  function goTo(date: string) {
    setSelectedDate(date)
    setMonth(monthOf(date))
  }

  if (!data) return <PageQueryState
    className="officer-calendar-page"
    error={setup.error}
    errorTitle="Could not load the calendar"
    isPending={setup.isPending}
    loadingLabel="Loading the fleet schedule"
    onRetry={() => { void setup.refetch() }}
  />

  const selected = bookings.find((booking) => booking.id === selectedId)
  const nameOf = (list: { id: string; name: string }[], id: string | null) => list.find((item) => item.id === id)?.name ?? 'Not assigned'
  const lessonCount = visible.filter(isLesson).length
  const isPastDay = selectedDate < schoolDate()

  return (
    <main className="officer-calendar-page">
      <PageHeader
        actions={activeTab === 'calendar' ? (
          <button type="button" className="calendar-primary-button" disabled={isPastDay} onClick={() => setBookingSeed({ date: selectedDate })}>
            <Plus size={17} /> {resourceMode === 'simulators' ? 'Book simulator session' : 'New booking'}
          </button>
        ) : undefined}
        description="Schedule lessons across vehicles, instructors, and simulators."
        eyebrow="Officer workspace"
        title="Calendar"
      />

      <nav className="calendar-page-tabs" role="tablist" aria-label="Calendar workspace tabs">
        <button type="button" role="tab" aria-selected={activeTab === 'calendar'} className={activeTab === 'calendar' ? 'is-active' : ''} onClick={() => setActiveTab('calendar')}><CalendarDays size={15} /> Calendar</button>
        <button type="button" role="tab" aria-selected={activeTab === 'shifts'} className={activeTab === 'shifts' ? 'is-active' : ''} onClick={() => setActiveTab('shifts')}><CalendarRange size={15} /> Shifts</button>
      </nav>

      {activeTab === 'shifts' ? <ShiftsPanel instructors={data.instructors} /> : (
      <>
      {notice && <p role="status">{notice}</p>}
      {conflict && (
        <div className="calendar-conflict">
          <ConflictBanner title="The lesson was not moved" description={conflict.message} actionLabel="Dismiss" onAction={() => setConflict(null)} />
          {conflict.alternatives.length > 0 && <div className="calendar-alternatives">
            <strong>Free times instead</strong>
            {conflict.alternatives.map((slot) => (
              <button type="button" disabled={move.isPending} key={`${slot.start_at}-${slot.vehicle_id}-${slot.instructor_id}`} onClick={() => {
                goTo(schoolDate(slot.start_at))
                move.mutate({ id: conflict.bookingId, start_at: slot.start_at, vehicle_id: slot.vehicle_id ?? undefined, instructor_id: slot.instructor_id ?? undefined })
              }}>
                <span>{prettyDateTime(slot.start_at)}</span>
                <small>{nameOf(data.vehicles, slot.vehicle_id)} · {nameOf(data.instructors, slot.instructor_id)}</small>
                <span className="calendar-alternative-action">Use slot</span>
              </button>
            ))}
          </div>}
        </div>
      )}
      {bookingsQuery.error && <p className="calendar-dialog-error" role="alert">{bookingsQuery.error.message}</p>}
      <div className="calendar-toolbar">
        <div className="calendar-date-navigation">
          <button type="button" aria-label="Previous day" onClick={() => goTo(addDays(selectedDate, -1))}><ChevronLeft size={18} /></button>
          <button type="button" aria-label="Next day" onClick={() => goTo(addDays(selectedDate, 1))}><ChevronRight size={18} /></button>
          <button type="button" className="calendar-today-button" onClick={() => goTo(schoolDate())}>Today</button>
          <strong>{prettyDate(selectedDate, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</strong>
        </div>
        <div className="calendar-view-switch" role="group" aria-label="Calendar resource view">
          <button type="button" className={resourceMode === 'vehicles' ? 'is-active' : ''} onClick={() => setResourceMode('vehicles')}><Car size={16} /> Cars and scooters <span>{data.vehicles.length}</span></button>
          <button type="button" className={resourceMode === 'instructors' ? 'is-active' : ''} onClick={() => setResourceMode('instructors')}><UserRound size={16} /> Instructors <span>{data.instructors.length}</span></button>
          <button type="button" className={resourceMode === 'simulators' ? 'is-active' : ''} onClick={() => setResourceMode('simulators')}><MonitorPlay size={16} /> Simulators <span>{data.simulators.length}</span></button>
        </div>
      </div>

      {resourceMode !== 'simulators' && <div className="calendar-filter-bar">
        <span className="calendar-filter-label"><SlidersHorizontal size={15} /> Filters</span>
        <label>
          <span className="sr-only">Vehicle type</span>
          <select value={vehicleTypeFilter} onChange={(event) => setVehicleTypeFilter(event.target.value as 'all' | VehicleType)}>
            <option value="all">All vehicle types</option>
            <option value="CAR">Cars</option>
            <option value="SCOOTER">Scooters</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Time of day</span>
          <select value={shift} onChange={(event) => setShift(event.target.value as typeof shift)}>
            <option value="all">All day</option>
            <option value="morning">Morning · before noon</option>
            <option value="afternoon">Afternoon · 12–5 PM</option>
            <option value="evening">Evening · after 5 PM</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Lesson status</span>
          <select value={lessonStatusFilter} onChange={(event) => setLessonStatusFilter(event.target.value as 'all' | LessonStatus)}>
            <option value="all">All lesson statuses</option>
            <option value="BOOKED">Booked</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </label>
        <button type="button" className={`calendar-filter-chip ${womenOnly ? 'is-active' : ''}`} aria-pressed={womenOnly} onClick={() => setWomenOnly((current) => !current)}>
          <UserRound size={15} /> Woman instructor
        </button>
        <span className="calendar-filter-count">{lessonCount} {lessonCount === 1 ? 'lesson' : 'lessons'}</span>
      </div>}

      <div className="calendar-workspace">
        <MiniMonth date={selectedDate} month={month} onDateChange={setSelectedDate} onMonthChange={setMonth} />
        <section className={`officer-calendar-main officer-calendar-main--${resourceMode}`} aria-label={`${resourceMode} schedule`}>
          <div className="calendar-legend">
            {resourceMode === 'simulators' ? <span><i className="calendar-legend__swatch calendar-legend__swatch--sim-booked" /> Booked</span> : <>
              <span><i className="calendar-legend__swatch calendar-legend__swatch--home" /> Home pick-up</span>
              <span><i className="calendar-legend__swatch calendar-legend__swatch--school" /> School pick-up</span>
              <span><i className="calendar-legend__swatch calendar-legend__swatch--rto" /> RTO duty</span>
              <span><i className="calendar-legend__swatch calendar-legend__swatch--maintenance" /> Blocked</span>
            </>}
          </div>
          <div className="calendar-grid-scroll" style={{ '--calendar-columns': resources.length } as CSSProperties}>
            <FullCalendar
              key={`${selectedDate}-${resourceMode}-${resources.length}`}
              plugins={[timeGridPlugin, interactionPlugin]}
              initialView="timeGrid"
              views={{ timeGrid: { duration: { days: Math.max(resources.length, 1) } } }}
              initialDate={selectedDate}
              headerToolbar={false}
              dayHeaderContent={({ date }) => resourceAt(date)?.title}
              events={events}
              height="calc(100vh - 315px)"
              slotMinTime="06:00:00"
              slotMaxTime="20:00:00"
              slotDuration="00:15:00"
              slotLabelInterval="01:00"
              slotLabelFormat={{ hour: 'numeric', minute: '2-digit', hour12: true }}
              allDaySlot={false}
              now={() => schoolStamp(new Date())}
              nowIndicator={selectedDate === schoolDate()}
              eventDurationEditable={false}
              dateClick={(info) => {
                if (isPastDay) return
                const id = resourceAt(info.date)?.id
                setBookingSeed({
                  date: selectedDate, startAt: toInstant(selectedDate, formatTime(info.date)),
                  ...(resourceMode === 'vehicles' ? { vehicleId: id } : resourceMode === 'instructors' ? { instructorId: id } : { simulatorId: id }),
                })
              }}
              eventClick={(info) => { if (info.event.extendedProps.bookingId) setSelectedId(info.event.id) }}
              eventDrop={(info) => {
                const { start } = info.event
                const resourceId = start && resourceAt(start)?.id
                if (!start || !resourceId) return info.revert()
                const changed = formatDate(start) !== formatDate(info.oldEvent.start ?? start)
                move.mutate({
                  id: info.event.id, start_at: toInstant(selectedDate, formatTime(start)),
                  ...(changed && (resourceMode === 'vehicles' ? { vehicle_id: resourceId } : { instructor_id: resourceId })),
                }, { onError: () => info.revert() })
              }}
              eventContent={(info) => {
                const booking = bookings.find((item) => item.id === info.event.extendedProps.bookingId)
                if (!booking) return <div className="calendar-buffer-content"><span />{info.event.title}</div>
                if (!isLesson(booking)) return <div className="calendar-special-event">{booking.kind === 'RTO_DUTY' ? <ShieldCheck size={14} /> : booking.kind === 'SIMULATOR' ? <MonitorPlay size={14} /> : <Wrench size={14} />} {info.event.title}</div>
                return <div className="calendar-lesson-content">
                  <strong>{info.event.title}</strong>
                  <LessonStatusBadge status={booking.status} compact />
                  <span><Clock3 size={11} /> {info.timeText}</span>
                  <small><MapPin size={11} /> {booking.pickupMode === 'HOME' ? 'Home pick-up' : 'School pick-up'}</small>
                </div>
              }}
            />
          </div>
          <p className="calendar-drag-hint">{resourceMode === 'simulators' ? 'Click an empty time to book a session.' : 'Drag a booked lesson to move it. Click an empty time to book.'}</p>
        </section>
      </div>
      </>
      )}

      {bookingSeed && <BookingDialog learners={data.learners} onBooked={(message) => { setNotice(message); setBookingSeed(null) }} onClose={() => setBookingSeed(null)} onSimulator={resourceMode === 'simulators'} seed={bookingSeed} />}
      {selected && <BookingDrawer
        booking={selected}
        instructor={nameOf(data.instructors, selected.instructorId)}
        key={selected.id}
        onClose={() => setSelectedId(null)}
        onDone={(message) => { setNotice(message); setSelectedId(null) }}
        title={isLesson(selected) ? nameOf(data.learners, selected.learnerId) : kindLabels[selected.kind]}
        vehicle={selected.simulatorId ? nameOf(data.simulators, selected.simulatorId) : nameOf(data.vehicles, selected.vehicleId)}
      />}
    </main>
  )
}

function BookingDialog({ seed, learners, onSimulator, onBooked, onClose }: {
  seed: BookingSeed
  learners: Learner[]
  onSimulator: boolean
  onBooked: (message: string) => void
  onClose: () => void
}) {
  // Enquiries and trial learners can book a trial lesson. The simulator needs a course.
  const choices = learners.filter((learner) => learner.status === 'ENROLLED' || (!onSimulator && learner.status !== 'COLD_CLOSED'))
  const [learnerId, setLearnerId] = useState('')
  const record = useQuery({ queryKey: ['learner-record', learnerId], queryFn: () => api.getLearnerRecord(learnerId), enabled: Boolean(learnerId) })
  return (
    <div className="learner-action-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section aria-labelledby="calendar-booking-title" aria-modal="true" className="learner-action-dialog" role="dialog">
        <header><span className="learner-action-dialog-icon"><CalendarDays size={18} /></span><button aria-label="Close booking dialog" className="learners-icon-button" onClick={onClose} type="button"><X size={18} /></button></header>
        <h2 id="calendar-booking-title">{onSimulator ? 'Book a simulator session' : 'Book a lesson'}</h2>
        <label className="calendar-form-field">Learner
          <select autoFocus onChange={(event) => setLearnerId(event.target.value)} value={learnerId}>
            <option value="">Choose a learner</option>
            {choices.map((learner) => <option key={learner.id} value={learner.id}>{learner.name}{learner.status === 'ENROLLED' ? '' : ' · trial lesson'}</option>)}
          </select>
        </label>
        {record.isFetching && !record.data && <LoadingSkeleton lines={3} />}
        {record.error && <p className="calendar-dialog-error" role="alert">{record.error.message}</p>}
        {record.data && <BookLessonForm key={record.data.id} learner={record.data} onBooked={onBooked} onCancel={onClose} onSimulator={onSimulator} seed={seed} />}
      </section>
    </div>
  )
}

type DrawerAction = 'cancel' | 'absent' | 'START' | 'END'
const actionLabels: Record<DrawerAction, string> = { cancel: 'Cancel booking', absent: 'Mark no-show', START: 'Start without a code', END: 'End without a code' }

function BookingDrawer({ booking, title, vehicle, instructor, onClose, onDone }: {
  booking: Booking
  title: string
  vehicle: string
  instructor: string
  onClose: () => void
  onDone: (message: string) => void
}) {
  const lesson = isLesson(booking) ? booking : null
  const [action, setAction] = useState<DrawerAction | null>(null)
  const [reason, setReason] = useState('')
  const [deduct, setDeduct] = useState(false)
  const [openedAt] = useState(() => Date.now())
  const preview = useQuery({ queryKey: ['cancel-preview', booking.id], queryFn: () => api.getCancelPreview(booking.id), enabled: action === 'cancel' && Boolean(lesson), staleTime: 0 })
  const run = useMutation({
    mutationFn: (name: DrawerAction) => name === 'cancel' ? api.cancelBooking(booking.id, reason.trim(), deduct)
      : name === 'absent' ? api.markAttendance(booking.id, 'ABSENT', reason.trim())
        : api.excuseProof(lesson?.lessonId ?? '', name, reason.trim()),
    onSuccess: (_, name) => onDone(`${title}: ${{ cancel: 'booking cancelled', absent: 'marked as a no-show', START: 'lesson started', END: 'lesson completed' }[name]}.`),
  })
  const session = useMutation({
    mutationFn: (step: 'start' | 'complete') => api.setSimulatorStatus(booking.id, step),
    onSuccess: (_, step) => onDone(`Simulator session ${step === 'start' ? 'started' : 'completed'}.`),
  })

  const hasStarted = Date.parse(booking.startAt) <= openedAt
  const actions: DrawerAction[] = !lesson
    ? booking.kind === 'SIMULATOR' && hasStarted ? ['cancel', 'absent'] : ['cancel']
    : lesson.status === 'BOOKED' ? ['cancel', ...(hasStarted ? ['absent', 'START'] as const : [])]
      : lesson.status === 'IN_PROGRESS' ? ['END'] : []
  const error = run.error ?? session.error ?? preview.error

  return (
    <section className="calendar-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="calendar-lesson-drawer" role="dialog" aria-modal="true" aria-labelledby="calendar-lesson-title">
        <header className="calendar-drawer-header">
          <div><p className="calendar-dialog-eyebrow">Booking details</p><h2 id="calendar-lesson-title">{title}</h2></div>
          <button type="button" className="calendar-dialog-close" aria-label="Close booking details" onClick={onClose}><X size={18} /></button>
        </header>
        {lesson && <div className="calendar-lesson-status"><LessonStatusBadge status={lesson.status} /></div>}
        <div className="calendar-drawer-time"><CalendarDays size={18} /><div><strong>{prettyDate(booking.date, { dateStyle: 'full' })}</strong><span>{prettyTime(booking.startTime)} – {prettyTime(schoolTime(booking.endAt))}</span></div></div>
        <div className="calendar-drawer-details">
          <div><Car size={17} /><span>{booking.simulatorId ? 'Simulator' : 'Vehicle'}</span><strong>{vehicle}</strong></div>
          {!booking.simulatorId && <div><UserRound size={17} /><span>Instructor</span><strong>{instructor}</strong></div>}
          {lesson && <div><MapPin size={17} /><span>Pick-up</span><strong>{lesson.pickupMode === 'HOME' ? lesson.pickupAddress ?? 'Home' : 'FirstGear school'}</strong></div>}
          <div><Clock3 size={17} /><span>Turnaround</span><strong>{booking.bufferMinutes} minutes</strong></div>
        </div>
        {error && <p className="calendar-dialog-error" role="alert">{error.message}</p>}
        {action ? (
          <form onSubmit={(event) => { event.preventDefault(); run.mutate(action) }}>
            {action === 'cancel' && preview.data && <div className="calendar-cancellation-notice">{preview.data.message}</div>}
            {action === 'cancel' && Boolean(preview.data?.quota_deduction) && <label className="calendar-offday-toggle"><input type="checkbox" checked={deduct} onChange={(event) => setDeduct(event.target.checked)} /><span><strong>Use up one lesson</strong><small>Leave this off to let the learner keep the lesson.</small></span></label>}
            <label className="calendar-form-field">Reason
              <textarea autoFocus required value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={300} placeholder="Kept in the audit trail" />
            </label>
            <div className="calendar-drawer-actions">
              <button type="button" className="calendar-secondary-button" onClick={() => setAction(null)}>Back</button>
              <button type="submit" className="calendar-danger-button" disabled={run.isPending || !reason.trim()}>{actionLabels[action]}</button>
            </div>
          </form>
        ) : (
          <div className="calendar-drawer-actions">
            <button type="button" className="calendar-secondary-button" onClick={onClose}>Done</button>
            {booking.kind === 'SIMULATOR' && (['start', 'complete'] as const).map((step) => <button type="button" className="calendar-primary-button" disabled={session.isPending} key={step} onClick={() => session.mutate(step)}>{step === 'start' ? 'Start session' : 'Complete session'}</button>)}
            {actions.map((name) => <button type="button" key={name} className="calendar-danger-button" onClick={() => setAction(name)}>{actionLabels[name]}</button>)}
          </div>
        )}
      </aside>
    </section>
  )
}

export default OfficerCalendarPage
