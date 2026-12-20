import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  CarFront,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  Repeat2,
  UserRound,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { ConflictBanner } from '@/components/shared/ConflictBanner'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { ApiError, errorText } from '@/lib/http'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { addDays, mondayOf, prettyDate, prettyTime, schoolDate, schoolTime, toInstant, weekday } from '@/lib/time'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'
import type { Instructor, Lesson, PickupMode, Slot } from '@/types/domain'
import '@/styles/learner-book.css'

const trialMinutes = 30
const recurringTimes = Array.from({ length: 13 }, (_, index) => `${String(index + 6).padStart(2, '0')}:00`)
const shortDate = { weekday: 'short', day: 'numeric', month: 'short' } as const
const longDate = { weekday: 'long', day: 'numeric', month: 'long' } as const

interface RecurringPreview {
  days: { date: string; free: boolean }[]
  slot: Slot | null
}

/** One instructor and one vehicle teach all five days, so look for a pair that is free on each of them. */
async function previewFiveDays(learnerId: string, firstDay: string, time: string, instructors: Instructor[], query: {
  enrollment_id: string; pickup_mode: PickupMode
}): Promise<RecurringPreview> {
  const dates = Array.from({ length: 5 }, (_, index) => addDays(firstDay, index))
  const start = Date.parse(toInstant(firstDay, time))
  const candidates = instructors.filter((item) => dates.every((date) => !item.weeklyOffDays.includes(weekday(date))))
  let best: RecurringPreview = { days: dates.map((date) => ({ date, free: false })), slot: null }
  for (const instructor of candidates) {
    const first = (await api.getFreeSlots(learnerId, { ...query, day: firstDay, instructor_id: instructor.id }))
      .find((slot) => Date.parse(slot.start_at) === start)
    if (!first) continue
    const rest = await Promise.all(dates.slice(1).map(async (date, index) =>
      (await api.getFreeSlots(learnerId, { ...query, day: date, instructor_id: instructor.id, vehicle_id: first.vehicle_id }))
        .some((slot) => Date.parse(slot.start_at) === start + (index + 1) * 86_400_000)))
    const days = [{ date: firstDay, free: true }, ...rest.map((free, index) => ({ date: dates[index + 1], free }))]
    if (rest.every(Boolean)) return { days, slot: first }
    if (days.filter((day) => day.free).length > best.days.filter((day) => day.free).length) best = { days, slot: null }
  }
  return best
}

export default function LearnerBookPage() {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const [today] = useState(() => schoolDate())
  const [selectedDate, setSelectedDate] = useState(() => addDays(today, 1))
  const [womenOnly, setWomenOnly] = useState(false)
  const [pickup, setPickup] = useState<PickupMode>('SCHOOL')
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null)
  const [manageTarget, setManageTarget] = useState<Lesson | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleStart, setRescheduleStart] = useState('')
  const [recurringTime, setRecurringTime] = useState('13:00')
  const [waitFrom, setWaitFrom] = useState('07:00')
  const [waitTo, setWaitTo] = useState('09:00')
  const [feedback, setFeedback] = useState('')

  const learnerId = account && isLearnerAuthorized(account, account.learnerId) ? account.learnerId : ''
  const dataQuery = useQuery({
    queryKey: ['learner-booking-data', learnerId],
    queryFn: async () => {
      const [learner, progress, lessons, vehicles, instructors, waitlist] = await Promise.all([
        api.getLearnerRecord(learnerId),
        api.getProgress(learnerId),
        api.getUpcomingLessons(),
        api.getVehicles(),
        api.getInstructors(),
        api.getWaitlist(learnerId),
      ])
      return { learner, courseName: progress.package_name, lessons: lessons.filter((lesson) => lesson.learnerId === learnerId), vehicles, instructors, waitlist, loadedAt: Date.now() }
    },
    enabled: Boolean(learnerId),
  })
  const learner = dataQuery.data?.learner
  const enrollmentId = learner?.enrollment?.status === 'ACTIVE' ? learner.enrollment.id : null
  const womanWanted = womenOnly || Boolean(learner?.wantsWomanInstructor)
  const slotFilters = { enrollment_id: enrollmentId, pickup_mode: pickup, ...(womanWanted && { wants_woman_instructor: true }) }

  const slotsQuery = useQuery({
    queryKey: ['free-slots', learnerId, selectedDate, slotFilters],
    queryFn: () => api.getFreeSlots(learnerId, { ...slotFilters, day: selectedDate }),
    enabled: Boolean(learner),
  })
  const recurringQuery = useQuery({
    queryKey: ['recurring-preview', learnerId, selectedDate, recurringTime, pickup, womanWanted],
    queryFn: () => previewFiveDays(
      learnerId, selectedDate, recurringTime,
      (dataQuery.data?.instructors ?? []).filter((item) => !womanWanted || item.gender === 'FEMALE'),
      { enrollment_id: enrollmentId ?? '', pickup_mode: pickup },
    ),
    enabled: Boolean(enrollmentId),
  })
  const rescheduleQuery = useQuery({
    queryKey: ['free-slots', learnerId, rescheduleDate, 'move', manageTarget?.id],
    queryFn: () => api.getFreeSlots(learnerId, {
      day: rescheduleDate, enrollment_id: manageTarget?.enrollmentId, pickup_mode: manageTarget?.pickupMode,
    }),
    enabled: Boolean(manageTarget && rescheduleDate),
  })
  const cancelPreview = useQuery({
    queryKey: ['cancel-preview', manageTarget?.id],
    queryFn: () => api.getCancelPreview(manageTarget?.id ?? ''),
    enabled: Boolean(manageTarget),
    staleTime: 0,
  })

  const done = (text: string) => {
    setFeedback(text)
    setSelectedSlot(null)
    setManageTarget(null)
  }
  const book = useMutation({
    mutationFn: (slot: Slot) => api.bookLesson(learnerId, {
      vehicle_id: slot.vehicle_id ?? '', instructor_id: slot.instructor_id ?? '', start_at: slot.start_at,
      enrollment_id: enrollmentId, pickup_mode: pickup,
    }),
    onSuccess: (_, slot) => done(`Lesson booked for ${prettyDate(slot.start_at, shortDate)} at ${prettyTime(schoolTime(slot.start_at))}.`),
    onError: () => setSelectedSlot(null),
  })
  const bookFive = useMutation({
    mutationFn: (slot: Slot) => api.bookFiveLessons(learnerId, {
      vehicle_id: slot.vehicle_id ?? '', instructor_id: slot.instructor_id ?? '', start_at: slot.start_at,
      enrollment_id: enrollmentId ?? '', pickup_mode: pickup,
    }),
    onSuccess: () => done('All 5 lessons are booked.'),
  })
  const reschedule = useMutation({
    mutationFn: ({ lesson, slot }: { lesson: Lesson; slot: Slot }) => api.reschedule(lesson.id, {
      start_at: slot.start_at, vehicle_id: slot.vehicle_id ?? undefined, instructor_id: slot.instructor_id ?? undefined,
    }),
    onSuccess: (_, { slot }) => done(`Lesson moved to ${prettyDate(slot.start_at, shortDate)} at ${prettyTime(schoolTime(slot.start_at))}.`),
  })
  const cancel = useMutation({
    mutationFn: (lesson: Lesson) => api.cancelBooking(lesson.id, cancelReason.trim()),
    onSuccess: () => done(cancelPreview.data?.quota_deduction
      ? 'Lesson cancelled. One lesson has been deducted from your quota.'
      : 'Lesson cancelled. No lesson was deducted from your quota.'),
  })
  const waitlist = useMutation({
    mutationFn: (change: { leave?: string; accept?: string }) => {
      if (change.leave) return api.leaveWaitlist(learnerId, change.leave)
      if (change.accept) return api.acceptOffer(learnerId, change.accept, pickup)
      return api.joinWaitlist(learnerId, enrollmentId ?? '', waitFrom, waitTo)
    },
    onSuccess: (_, change) => done(change.leave ? 'You left the waitlist.' : change.accept ? 'The offered lesson is booked.' : 'You’re on the waitlist. We’ll offer you a lesson if a place opens.'),
  })
  const mutations = [book, bookFive, reschedule, cancel, waitlist]
  const busy = mutations.some((mutation) => mutation.isPending)
  const failure = mutations.find((mutation) => mutation.error)?.error
  const run = (action: () => void) => {
    mutations.forEach((mutation) => mutation.reset())
    setFeedback('')
    action()
  }

  if (!learnerId || !canAccessAction(getAccessRole(activeRole, account?.type), account?.type === 'parent' ? 'learner.authorizedProfile.view' : 'learner.ownProfile.view')) {
    return <main className="learner-book-page"><PermissionDenied description="This account does not have an authorized learner profile for booking." title="Permission denied" /></main>
  }
  if (!dataQuery.data || !learner) {
    return <PageQueryState className="learner-book-page" error={dataQuery.error} errorTitle="Could not load booking options" isPending={dataQuery.isPending} loadingLabel="Loading your lesson schedule" onRetry={() => { void dataQuery.refetch() }} />
  }
  if (account?.type === 'parent' && viewingProfile === 'account') {
    return (
      <main className="learner-book-page">
        <section className="learner-book-parent-note">
          <CalendarDays size={20} />
          <div><h1>Switch to the learner profile to book</h1><p>Use the profile switcher above to manage lessons for {learner.name}.</p></div>
        </section>
      </main>
    )
  }

  const { instructors, vehicles, loadedAt } = dataQuery.data
  const { entries, offers } = dataQuery.data.waitlist
  const duration = learner.enrollment?.lesson_duration_min ?? trialMinutes
  const instructorName = (id: string | null) => instructors.find((item) => item.id === id)?.name ?? 'Instructor assigned'
  const canPickUp = learner.area !== 'Not recorded' && learner.enrollment?.includes_home_pickup !== false
  const weekStart = mondayOf(selectedDate)
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const upcomingLessons = dataQuery.data.lessons
    .filter((lesson) => lesson.status === 'BOOKED' && Date.parse(lesson.startAt) > loadedAt)
    .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt))
  const rescheduleSlot = rescheduleQuery.data?.find((slot) => slot.start_at === rescheduleStart)

  function chooseWeek(direction: -1 | 1) {
    const monday = addDays(weekStart, direction * 7)
    setSelectedDate(monday < today ? today : monday)
  }

  function startManaging(lesson: Lesson) {
    setManageTarget(lesson)
    setCancelReason('')
    setRescheduleDate(lesson.date)
    setRescheduleStart('')
  }

  return (
    <main className="learner-book-page">
      <header className="learner-book-heading">
        <div>
          <p>LESSON SCHEDULING</p>
          <h1>Book a lesson</h1>
          <span>Choose an open time that works for you.</span>
        </div>
        <div className="learner-book-quota" aria-label="Quota remaining">
          <strong>{learner.quota?.remaining_lessons ?? 'Trial'}</strong>
          <span>{learner.quota ? 'lessons left' : 'lesson'}</span>
        </div>
      </header>

      {failure && <ConflictBanner actionLabel="Dismiss" description={errorText(failure)} onAction={() => mutations.forEach((mutation) => mutation.reset())} title={failure instanceof ApiError && failure.status === 409 ? 'That did not fit the schedule' : 'Could not save'} />}

      <section className="learner-book-course" aria-label="Course and vehicle">
        <span><CarFront size={17} /></span>
        <div><small>BOOKING FOR</small><strong>{dataQuery.data.courseName ?? 'Trial lesson'}</strong></div>
        <b>{learner.vehicle === 'SCOOTER' ? 'Scooter' : 'Car'} · {duration} min</b>
      </section>

      {feedback && (
        <div className="learner-book-feedback learner-book-feedback--success" role="status">
          <Check size={17} />
          <span>{feedback}</span>
          <button aria-label="Dismiss message" onClick={() => setFeedback('')} type="button"><X size={15} /></button>
        </div>
      )}

      <section className="learner-book-calendar" aria-label="Choose a lesson date">
        <div className="learner-book-section-heading">
          <div><h2>Choose a day</h2><p>{prettyDate(weekStart, { month: 'long', year: 'numeric' })}</p></div>
          <div className="learner-book-week-controls">
            <button aria-label="Previous week" disabled={weekStart <= today} onClick={() => chooseWeek(-1)} type="button"><ChevronLeft size={17} /></button>
            <button aria-label="Next week" onClick={() => chooseWeek(1)} type="button"><ChevronRight size={17} /></button>
          </div>
        </div>
        <div className="learner-book-week-strip">
          {weekDays.map((date) => {
            const isPast = date < today
            return (
              <button
                aria-pressed={selectedDate === date}
                className={`learner-book-day${selectedDate === date ? ' is-selected' : ''}`}
                disabled={isPast}
                key={date}
                onClick={() => setSelectedDate(date)}
                type="button"
              >
                <span>{prettyDate(date, { weekday: 'short' })}</span><strong>{Number(date.slice(8))}</strong>
              </button>
            )
          })}
        </div>
      </section>

      <section className="learner-book-slots">
        <div className="learner-book-section-heading">
          <div><h2>Available times</h2><p>{prettyDate(selectedDate, longDate)}</p></div>
          <label className="learner-book-women-toggle">
            <input checked={womanWanted} disabled={learner.wantsWomanInstructor} onChange={(event) => setWomenOnly(event.target.checked)} type="checkbox" />
            <span>Woman instructor</span>
          </label>
        </div>
        <fieldset className="learner-book-pickup">
          <legend>Pick-up choice</legend>
          {canPickUp && <label><input checked={pickup === 'HOME'} onChange={() => setPickup('HOME')} type="radio" /> Home pick-up <small>{learner.area}</small></label>}
          <label><input checked={pickup === 'SCHOOL'} onChange={() => setPickup('SCHOOL')} type="radio" /> FirstGear school</label>
        </fieldset>
        {slotsQuery.error ? (
          <p className="learner-book-empty" role="alert">{slotsQuery.error.message}</p>
        ) : slotsQuery.isPending ? (
          <p className="learner-book-empty" role="status">Checking open times…</p>
        ) : slotsQuery.data.length ? (
          <div className="learner-book-slot-list">
            {slotsQuery.data.map((slot) => (
              <button className="learner-book-slot" key={slot.start_at} onClick={() => setSelectedSlot(slot)} type="button">
                <span className="learner-book-slot-time"><Clock3 size={15} />{prettyTime(schoolTime(slot.start_at))}</span>
                <span className="learner-book-slot-detail"><UserRound size={14} />{instructorName(slot.instructor_id)}</span>
                <span className="learner-book-slot-open"><i />Available</span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        ) : (
          <p className="learner-book-empty">No available times on this day. Try another date.</p>
        )}
        <p className="learner-book-availability-note">Book, move or cancel at least 3 hours before the lesson.</p>
      </section>

      {enrollmentId && (
        <section className="learner-book-slots">
          <div className="learner-book-section-heading"><div><h2>Waitlist</h2><p>No time that suits you? We offer you the first place that opens.</p></div></div>
          {offers.map((offer) => (
            <div className="learner-book-waitlist" key={offer.id}>
              <div><strong>{prettyDate(offer.start_at, shortDate)} · {prettyTime(schoolTime(offer.start_at))}</strong><span>Offered to you until {prettyTime(schoolTime(offer.expires_at))}</span></div>
              <button disabled={busy} onClick={() => run(() => waitlist.mutate({ accept: offer.id }))} type="button">Accept</button>
            </div>
          ))}
          {entries.map((entry) => (
            <div className="learner-book-waitlist" key={entry.id}>
              <div><strong>{prettyTime(entry.from_time.slice(0, 5))} – {prettyTime(entry.to_time.slice(0, 5))}</strong><span>You are on the waitlist for this time of day.</span></div>
              <button disabled={busy} onClick={() => run(() => waitlist.mutate({ leave: entry.id }))} type="button">Leave</button>
            </div>
          ))}
          <div className="learner-book-waitlist">
            <label>From <input onChange={(event) => setWaitFrom(event.target.value)} type="time" value={waitFrom} /></label>
            <label>To <input onChange={(event) => setWaitTo(event.target.value)} type="time" value={waitTo} /></label>
            <button disabled={busy || !waitFrom || waitFrom >= waitTo} onClick={() => run(() => waitlist.mutate({}))} type="button">Join waitlist</button>
          </div>
        </section>
      )}

      {enrollmentId && (
        <section className="learner-book-recurring">
          <div className="learner-book-section-heading">
            <div><h2><Repeat2 size={17} /> 5 days in a row</h2><p>The same time, instructor and vehicle, starting {prettyDate(selectedDate, shortDate)}.</p></div>
          </div>
          <label className="learner-book-recurring-time">
            <span>Start time</span>
            <select onChange={(event) => setRecurringTime(event.target.value)} value={recurringTime}>
              {recurringTimes.map((time) => <option key={time} value={time}>{prettyTime(time)}</option>)}
            </select>
          </label>
          {recurringQuery.isPending && <p className="learner-book-empty" role="status">Checking 5 days…</p>}
          {recurringQuery.error && <p className="learner-book-empty" role="alert">{recurringQuery.error.message}</p>}
          <div className="learner-book-recurring-preview" aria-label="Recurring lesson preview">
            {recurringQuery.data?.days.map((day) => (
              <div className={day.free ? 'is-available' : 'is-full'} key={day.date}>
                <span>{prettyDate(day.date, shortDate)}</span>
                <strong>{day.free ? 'Available' : 'Full'}</strong>
              </div>
            ))}
          </div>
          {recurringQuery.data && !recurringQuery.data.slot && (
            <p className="learner-book-partial-note"><AlertTriangle size={15} /> All 5 days must be free. Choose another start day or time.</p>
          )}
          <button className="learner-book-recurring-action" disabled={busy || !recurringQuery.data?.slot} onClick={() => { const slot = recurringQuery.data?.slot; if (slot) run(() => bookFive.mutate(slot)) }} type="button">
            Book all 5 lessons
          </button>
        </section>
      )}

      <section className="learner-book-upcoming">
        <div className="learner-book-section-heading">
          <div><h2>Upcoming lessons</h2><p>Reschedule or cancel a booked session.</p></div>
          <CalendarDays size={18} />
        </div>
        {upcomingLessons.length ? upcomingLessons.map((lesson) => (
            <article className="learner-book-upcoming-row" key={lesson.id}>
              <div><strong>{prettyDate(lesson.date, shortDate)} · {prettyTime(lesson.startTime)}</strong><span>{lesson.durationMinutes} min · {instructorName(lesson.instructorId)}</span></div>
              <button onClick={() => startManaging(lesson)} type="button">Manage</button>
            </article>
        )) : <p className="learner-book-empty">No upcoming lessons yet. Choose an available time above to book one.</p>}
      </section>

      {selectedSlot && (
        <div className="learner-book-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedSlot(null) }}>
          <section aria-label="Confirm lesson" aria-modal="true" className="learner-book-sheet" role="dialog">
            <header><div><p>CONFIRM YOUR LESSON</p><h2>{prettyDate(selectedSlot.start_at, longDate)}</h2></div><button aria-label="Close confirmation" onClick={() => setSelectedSlot(null)} type="button"><X size={18} /></button></header>
            <div className="learner-book-summary">
              <div><Clock3 size={17} /><span><small>TIME &amp; DURATION</small><strong>{prettyTime(schoolTime(selectedSlot.start_at))} · {duration} minutes</strong></span></div>
              <div><UserRound size={17} /><span><small>INSTRUCTOR</small><strong>{instructorName(selectedSlot.instructor_id)}</strong></span></div>
              <div><CarFront size={17} /><span><small>VEHICLE</small><strong>{vehicles.find((item) => item.id === selectedSlot.vehicle_id)?.model ?? 'School vehicle'}</strong></span></div>
              <div><MapPin size={17} /><span><small>PICK-UP</small><strong>{pickup === 'HOME' ? `Home · ${learner.area}` : 'FirstGear school'}</strong></span></div>
            </div>
            <p className="learner-book-quota-note"><Check size={16} /> No quota is used now. One lesson counts after it is completed.</p>
            <button className="learner-book-confirm" disabled={busy} onClick={() => run(() => book.mutate(selectedSlot))} type="button">Confirm booking</button>
          </section>
        </div>
      )}

      {manageTarget && (
        <div className="learner-book-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setManageTarget(null) }}>
          <section aria-label="Reschedule or cancel lesson" aria-modal="true" className="learner-book-sheet" role="dialog">
            <header><div><p>MANAGE LESSON</p><h2>{prettyDate(manageTarget.date, longDate)} · {prettyTime(manageTarget.startTime)}</h2></div><button aria-label="Close lesson management" onClick={() => setManageTarget(null)} type="button"><X size={18} /></button></header>
            {failure && <p className="learner-book-empty" role="alert">{errorText(failure)}</p>}
            <div className={`learner-book-cutoff${cancelPreview.data?.quota_deduction ? ' is-warning' : ''}`}>
              <AlertTriangle size={17} />
              <p>{cancelPreview.data?.message ?? cancelPreview.error?.message ?? 'Checking the cancellation rules…'}</p>
            </div>
            <div className="learner-book-reschedule">
              <label>Move to another day <input min={today} onChange={(event) => { setRescheduleDate(event.target.value); setRescheduleStart('') }} type="date" value={rescheduleDate} /></label>
              <label htmlFor="learner-reschedule-slot">New start time</label>
              <select id="learner-reschedule-slot" onChange={(event) => setRescheduleStart(event.target.value)} value={rescheduleStart}>
                <option value="">{rescheduleQuery.isFetching ? 'Checking open times…' : rescheduleQuery.data?.length ? 'Choose a time' : 'No open times on this day'}</option>
                {rescheduleQuery.data?.map((slot) => <option key={slot.start_at} value={slot.start_at}>{prettyTime(schoolTime(slot.start_at))} · {instructorName(slot.instructor_id)}</option>)}
              </select>
              <button className="learner-book-confirm" disabled={busy || !rescheduleSlot} onClick={() => { if (rescheduleSlot) run(() => reschedule.mutate({ lesson: manageTarget, slot: rescheduleSlot })) }} type="button"><ArrowLeftRight size={16} /> Confirm reschedule</button>
            </div>
            <label className="learner-book-cancel-reason">
              Cancellation reason
              <textarea onChange={(event) => setCancelReason(event.target.value)} placeholder="Tell us why you need to cancel" value={cancelReason} />
            </label>
            <button className="learner-book-cancel" disabled={busy || !cancelReason.trim()} onClick={() => run(() => cancel.mutate(manageTarget))} type="button">Cancel lesson{cancelPreview.data?.quota_deduction ? ' · 1 lesson quota' : ''}</button>
            <p className="learner-book-manage-footnote">Your cancellation is recorded with its time, reason, and quota impact.</p>
          </section>
        </div>
      )}
    </main>
  )
}
