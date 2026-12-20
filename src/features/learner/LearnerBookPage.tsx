import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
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
import { calculateLessonQuotaUsage } from '@/lib/lessonStatus'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import { coursePackages } from '@/config/coursePackages'
import type { LessonStatus, MockInstructor, MockLesson, MockVehicle, VehicleType } from '@/mocks/types'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { useLearnerBookingStore, type LessonPickupChoice } from '@/stores/learnerBookingStore'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useLessonStatusStore } from '@/stores/lessonStatusStore'
import { useRoleStore } from '@/stores/roleStore'
import '@/styles/learner-book.css'

const slotTimes = ['07:00', '08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00']
const emptyLessons: MockLesson[] = []
const lessonDurationOptions = [...coursePackages.fresher, ...coursePackages.refresher]

interface AvailableSlot {
  date: string
  startTime: string
  instructor: MockInstructor
  vehicle: MockVehicle
}

function localDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseDate(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

function addDays(date: Date, amount: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

function mondayOf(date: Date) {
  const monday = new Date(date)
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  monday.setHours(12, 0, 0, 0)
  return monday
}

function formatDay(date: string) {
  return parseDate(date).toLocaleDateString('en-IN', { weekday: 'short' })
}

function formatDate(date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return parseDate(date).toLocaleDateString('en-IN', options)
}

function formatTime(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const displayHour = hour % 12 || 12
  return `${displayHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

function timeInMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function overlaps(startTime: string, duration: number, lesson: MockLesson) {
  const start = timeInMinutes(startTime)
  const otherStart = timeInMinutes(lesson.startTime)
  return start < otherStart + lesson.durationMinutes && otherStart < start + duration
}

function packageDuration(packageId: string | undefined, detail: string | undefined, type: VehicleType) {
  const packageDetails = lessonDurationOptions.find((item) => item.slug === packageId)
  const parsedDuration = detail?.match(/×\s*(\d+)\s*min/i)?.[1]
  const parsedCount = detail?.match(/(\d+)\s+lessons?/i)?.[1]
  return {
    duration: packageDetails?.lessonDurationMinutes ?? (Number(parsedDuration) || (type === 'CAR' ? 45 : 30)),
    quota: packageDetails?.lessonCount ?? (Number(parsedCount) || 0),
  }
}

function findAvailableSlot(
  date: string,
  startTime: string,
  duration: number,
  vehicleType: VehicleType,
  lessons: MockLesson[],
  instructors: MockInstructor[],
  vehicles: MockVehicle[],
  womenOnly: boolean,
  excludeLessonId?: string,
): AvailableSlot | null {
  const mondayMorningFull = parseDate(date).getDay() === 1 && startTime === '07:00'
  if (mondayMorningFull) return null

  const conflicts = lessons.filter((lesson) =>
    lesson.id !== excludeLessonId
    && lesson.date === date
    && lesson.status !== 'CANCELLED'
    && lesson.status !== 'NO_SHOW'
    && overlaps(startTime, duration, lesson),
  )
  const instructor = instructors.find((item) =>
    (!womenOnly || item.gender === 'WOMAN')
    && !conflicts.some((lesson) => lesson.instructorId === item.id),
  )
  const vehicle = vehicles.find((item) =>
    item.type === vehicleType
    && !conflicts.some((lesson) => lesson.vehicleId === item.id),
  )
  return instructor && vehicle ? { date, startTime, instructor, vehicle } : null
}

function getNextMonday(timestamp: number) {
  const date = new Date(timestamp)
  const daysUntilMonday = (8 - date.getDay()) % 7 || 7
  return mondayOf(addDays(date, daysUntilMonday))
}

function dateForTimestamp(timestamp: number) {
  return localDate(new Date(timestamp))
}

function minuteOfDay(timestamp: number) {
  const date = new Date(timestamp)
  return date.getHours() * 60 + date.getMinutes()
}

function lessonStartTimestamp(date: string, time: string) {
  return new Date(`${date}T${time}:00`).getTime()
}

function statusIsUpcoming(status: LessonStatus) {
  return status === 'BOOKED'
}

export default function LearnerBookPage() {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const bookings = useLearnerBookingStore((state) => state.bookings)
  const lessonOverrides = useLearnerBookingStore((state) => state.lessonOverrides)
  const waitlistRequests = useLearnerBookingStore((state) => state.waitlistRequests)
  const addBooking = useLearnerBookingStore((state) => state.addBooking)
  const addBookings = useLearnerBookingStore((state) => state.addBookings)
  const rescheduleLesson = useLearnerBookingStore((state) => state.rescheduleLesson)
  const joinWaitlist = useLearnerBookingStore((state) => state.joinWaitlist)
  const transitionLesson = useLessonStatusStore((state) => state.transitionLesson)
  const statusEvents = useLessonStatusStore((state) => state.events)
  const [weekStart, setWeekStart] = useState(() => mondayOf(addDays(new Date(), 1)))
  const [selectedDate, setSelectedDate] = useState(() => localDate(addDays(new Date(), 1)))
  const [womenOnly, setWomenOnly] = useState(false)
  const [pickup, setPickup] = useState<LessonPickupChoice>('HOME')
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null)
  const [manageTarget, setManageTarget] = useState<MockLesson | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [rescheduleValue, setRescheduleValue] = useState('')
  const [recurringTime, setRecurringTime] = useState('07:00')
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(null)
  const [conflict, setConflict] = useState<{ title: string; description: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const dataQuery = useQuery({
    queryKey: ['learner-booking-data', account?.learnerId],
    queryFn: async () => {
      const [learners, packages, lessons, vehicles, instructors, today] = await Promise.all([
        api.getLearners(),
        api.getPackages(),
        api.getCurrentWeekLessons(),
        api.getVehicles(),
        api.getInstructors(),
        api.getToday(),
      ])
      const learnerId = account && isLearnerAuthorized(account, account.learnerId) ? account.learnerId : ''
      return {
        learners: learners.filter((learner) => learner.id === learnerId),
        packages,
        lessons: lessons.map((lesson) => lesson.learnerId === learnerId ? lesson : { ...lesson, learnerId: '' }),
        vehicles,
        instructors,
        today,
      }
    },
    staleTime: 30_000,
  })

  const learner = account && isLearnerAuthorized(account, account.learnerId)
    ? dataQuery.data?.learners.find((item) => item.id === account.learnerId)
    : undefined
  const course = dataQuery.data?.packages.find((item) => item.id === learner?.packageId)
  const vehicleType: VehicleType = course?.vehicle === 'bike' ? 'SCOOTER' : 'CAR'
  const { duration, quota } = packageDuration(course?.id, course?.detail, vehicleType)
  const allLessons = useMemo(
    () => [
      ...(dataQuery.data?.lessons ?? emptyLessons).map((lesson) => lessonOverrides[lesson.id] ?? lesson),
      ...bookings,
    ],
    [bookings, dataQuery.data?.lessons, lessonOverrides],
  )
  const lessonsWithStatus = useLessonsWithStatus(allLessons)
  const quotaUsage = learner
    ? calculateLessonQuotaUsage(learner.id, lessonsWithStatus, statusEvents)
    : { completedLessons: 0, policyDeductions: 0, used: 0 }
  const quotaLeft = quota > 0 ? Math.max(quota - quotaUsage.used, 0) : null

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => localDate(addDays(weekStart, index))),
    [weekStart],
  )
  const weeklySlotPreviews = useMemo(() => {
    const today = dataQuery.data?.today ?? dateForTimestamp(now)
    return slotTimes.map((startTime) => {
      if (selectedDate < today || (selectedDate === today && timeInMinutes(startTime) <= minuteOfDay(now))) return null
      return {
        startTime,
        slot: findAvailableSlot(
          selectedDate,
          startTime,
          duration,
          vehicleType,
          lessonsWithStatus,
          dataQuery.data?.instructors ?? [],
          dataQuery.data?.vehicles ?? [],
          womenOnly,
        ),
      }
    }).filter((preview): preview is { startTime: string; slot: AvailableSlot | null } => preview !== null)
  }, [dataQuery.data, duration, lessonsWithStatus, now, selectedDate, vehicleType, womenOnly])

  const recurringMonday = getNextMonday(now)
  const recurringPreviews = useMemo(() => Array.from({ length: 5 }, (_, index) => {
    const date = localDate(addDays(recurringMonday, index))
    const slot = findAvailableSlot(
      date,
      recurringTime,
      duration,
      vehicleType,
      lessonsWithStatus,
      dataQuery.data?.instructors ?? [],
      dataQuery.data?.vehicles ?? [],
      womenOnly,
    )
    return { date, startTime: recurringTime, slot, available: slot !== null }
  }), [dataQuery.data, duration, lessonsWithStatus, recurringMonday, recurringTime, vehicleType, womenOnly])

  const upcomingLessons = useMemo(() => {
    const today = dataQuery.data?.today ?? dateForTimestamp(now)
    return lessonsWithStatus
      .filter((lesson) => lesson.learnerId === learner?.id && statusIsUpcoming(lesson.status))
      .filter((lesson) => {
        if (lesson.date > today) return true
        if (lesson.date < today) return false
        return timeInMinutes(lesson.startTime) > minuteOfDay(now)
      })
      .sort((left, right) => `${left.date} ${left.startTime}`.localeCompare(`${right.date} ${right.startTime}`))
  }, [dataQuery.data?.today, learner?.id, lessonsWithStatus, now])

  const rescheduleOptions = useMemo(() => {
    if (!manageTarget) return []
    return weekDays.flatMap((date) => slotTimes.flatMap((startTime) => {
      const today = dataQuery.data?.today ?? dateForTimestamp(now)
      if (date < today || (date === today && timeInMinutes(startTime) <= minuteOfDay(now))) return []
      if (date === manageTarget.date && startTime === manageTarget.startTime) return []
      const slot = findAvailableSlot(
        date,
        startTime,
        manageTarget.durationMinutes,
        vehicleType,
        lessonsWithStatus,
        dataQuery.data?.instructors ?? [],
        dataQuery.data?.vehicles ?? [],
        womenOnly,
        manageTarget.id,
      )
      return slot ? [{ slot, value: `${date}|${startTime}` }] : []
    }))
  }, [dataQuery.data, lessonsWithStatus, manageTarget, now, vehicleType, weekDays, womenOnly])

  const pageState = (dataQuery.isPending || dataQuery.isError || !dataQuery.data) && <PageQueryState
    className="learner-book-page"
    error={dataQuery.isError || !dataQuery.data ? dataQuery.error ?? new Error('Booking options are unavailable.') : undefined}
    errorTitle="Could not load booking options"
    isPending={dataQuery.isPending}
    loadingLabel="Loading your lesson schedule"
    onRetry={() => { void dataQuery.refetch() }}
  />
  if (pageState) return pageState
  if (!dataQuery.data) return <PageQueryState className="learner-book-page" error={dataQuery.error ?? new Error('Booking options are unavailable.')} errorTitle="Could not load booking options" isPending={false} loadingLabel="Loading your lesson schedule" onRetry={() => { void dataQuery.refetch() }} />
  if (!learner || !canAccessAction(getAccessRole(activeRole, account?.type), account?.type === 'parent' ? 'learner.authorizedProfile.view' : 'learner.ownProfile.view')) {
    return <main className="learner-book-page"><PermissionDenied description="This account does not have an authorized learner profile for booking." title="Permission denied" /></main>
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

  const data = dataQuery.data
  const activeLearner = learner
  const today = data.today ?? dateForTimestamp(now)
  const currentMinute = minuteOfDay(now)
  const coursePolicy = data.packages.find((item) => item.id === activeLearner.packageId)
  const homePickupLabel = `${activeLearner.area}, Pune`
  const currentWaitlistRequest = waitlistRequests.find((item) =>
    item.learnerId === activeLearner.id && item.date === selectedDate && item.startTime === '07:00',
  )

  function chooseWeek(direction: -1 | 1) {
    const nextWeek = addDays(weekStart, direction * 7)
    setWeekStart(nextWeek)
    const nextDates = Array.from({ length: 7 }, (_, index) => localDate(addDays(nextWeek, index)))
    const nextDate = nextDates.find((date) => date >= today)
    setSelectedDate(nextDate ?? nextDates[0])
    setFeedback(null)
  }

  function createLesson(slot: AvailableSlot, id: string): MockLesson {
    return {
      id,
      learnerId: activeLearner.id,
      instructorId: slot.instructor.id,
      vehicleId: slot.vehicle.id,
      date: slot.date,
      startTime: slot.startTime,
      durationMinutes: duration,
      status: 'BOOKED',
    }
  }

  function confirmBooking() {
    if (!selectedSlot) return
    const refreshedSlot = findAvailableSlot(
      selectedSlot.date,
      selectedSlot.startTime,
      duration,
      vehicleType,
      lessonsWithStatus,
      data.instructors,
      data.vehicles,
      womenOnly,
    )
    if (!refreshedSlot
      || refreshedSlot.vehicle.id !== selectedSlot.vehicle.id
      || refreshedSlot.instructor.id !== selectedSlot.instructor.id) {
      setConflict({
        title: '409 · Booking slot changed',
        description: 'This slot is no longer available with the selected instructor and vehicle. Refresh the schedule and choose another time.',
      })
      setSelectedSlot(null)
      return
    }
    const lesson = createLesson(selectedSlot, `learner-booking-${Date.now()}`)
    addBooking(lesson, pickup)
    setSelectedSlot(null)
    setFeedback({ tone: 'success', text: `Lesson booked for ${formatDate(lesson.date, { weekday: 'short', day: 'numeric', month: 'short' })} at ${formatTime(lesson.startTime)}.` })
  }

  function bookRecurringLessons() {
    const successfulSlots = recurringPreviews.flatMap((preview) => preview.slot ? [preview.slot] : [])
    if (!successfulSlots.length) {
      setFeedback({ tone: 'error', text: 'No weekday slots were available for this recurring time. Choose another time and preview again.' })
      return
    }
    const lessons = successfulSlots.map((slot, index) => createLesson(slot, `learner-recurring-${Date.now()}-${index}`))
    addBookings(lessons, pickup)
    const unavailableCount = recurringPreviews.length - successfulSlots.length
    setFeedback({
      tone: unavailableCount ? 'warning' : 'success',
      text: unavailableCount
        ? `${successfulSlots.length} of 5 lessons booked. ${unavailableCount} ${unavailableCount === 1 ? 'weekday was' : 'weekdays were'} unavailable; no unavailable sessions were booked.`
        : 'All 5 weekday lessons are booked.',
    })
  }

  function requestWaitlist() {
    const joined = joinWaitlist({
      id: `waitlist-${Date.now()}`,
      learnerId: activeLearner.id,
      date: selectedDate,
      startTime: '07:00',
      createdAt: new Date().toISOString(),
    })
    setFeedback({
      tone: joined ? 'success' : 'warning',
      text: joined ? 'You’re on the 7:00 AM waitlist. We’ll let you know if a place opens.' : 'You’re already on the waitlist for this slot.',
    })
  }

  function startManaging(lesson: MockLesson) {
    setManageTarget(lesson)
    setCancelReason('')
    setRescheduleValue('')
  }

  function confirmReschedule() {
    if (!manageTarget || !rescheduleValue) return
    const [date, startTime] = rescheduleValue.split('|')
    const slot = findAvailableSlot(
      date,
      startTime,
      manageTarget.durationMinutes,
      vehicleType,
      lessonsWithStatus,
      data.instructors,
      data.vehicles,
      womenOnly,
      manageTarget.id,
    )
    if (!slot) {
      setFeedback({ tone: 'error', text: 'That slot has just become unavailable. Choose another time.' })
      setConflict({
        title: '409 · Reschedule conflict',
        description: 'That lesson time was just taken. Choose a different available slot.',
      })
      return
    }
    rescheduleLesson(
      { ...manageTarget, date, startTime, instructorId: slot.instructor.id, vehicleId: slot.vehicle.id },
      manageTarget,
    )
    setManageTarget(null)
    setFeedback({ tone: 'success', text: `Lesson moved to ${formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' })} at ${formatTime(startTime)}.` })
  }

  function confirmCancellation() {
    if (!manageTarget || !cancelReason.trim()) return
    const start = lessonStartTimestamp(manageTarget.date, manageTarget.startTime)
    const hoursUntil = (start - Date.now()) / 3_600_000
    const insideCutoff = hoursUntil >= 0 && hoursUntil < 3
    const consumesQuota = insideCutoff && Boolean(coursePolicy?.lateCancellationConsumesQuota)
    const result = transitionLesson(manageTarget.id, manageTarget.status, 'CANCELLED', {
      actor: `Learner: ${activeLearner.name}`,
      reason: cancelReason,
      quotaImpact: consumesQuota ? 'CONSUMED' : 'NOT_CONSUMED',
      entityLabel: `${activeLearner.name} · ${manageTarget.date} ${manageTarget.startTime}`,
      relatedEntityIds: [activeLearner.id],
    })
    if (!result.ok) {
      setFeedback({ tone: 'error', text: result.error })
      return
    }
    setManageTarget(null)
    setFeedback({
      tone: consumesQuota ? 'warning' : 'success',
      text: consumesQuota ? 'Lesson cancelled. One lesson has been deducted from your quota.' : 'Lesson cancelled. No lesson was deducted from your quota.',
    })
  }

  const activeLessonStart = manageTarget
    ? lessonStartTimestamp(manageTarget.date, manageTarget.startTime)
    : 0
  const hoursUntilManagedLesson = (activeLessonStart - now) / 3_600_000
  const cancellationInsideCutoff = hoursUntilManagedLesson >= 0 && hoursUntilManagedLesson < 3
  const cancellationConsumesQuota = cancellationInsideCutoff && Boolean(coursePolicy?.lateCancellationConsumesQuota)
  const isMondaySevenPassed = selectedDate === today && currentMinute >= 7 * 60
  const mondaySevenFull = parseDate(selectedDate).getDay() === 1 && !isMondaySevenPassed
  const alreadyWaitlisted = Boolean(currentWaitlistRequest)

  return (
    <main className="learner-book-page">
      <header className="learner-book-heading">
        <div>
          <p>LESSON SCHEDULING</p>
          <h1>Book a lesson</h1>
          <span>Choose an open time that works for you.</span>
        </div>
        <div className="learner-book-quota" aria-label="Quota remaining">
          <strong>{quotaLeft === null ? 'Flexible' : quotaLeft}</strong>
          <span>{quotaLeft === null ? 'package' : 'lessons left'}</span>
        </div>
      </header>

      {conflict && <ConflictBanner actionLabel="Dismiss" description={conflict.description} onAction={() => setConflict(null)} title={conflict.title} />}

      <section className="learner-book-course" aria-label="Course and vehicle">
        <span><CarFront size={17} /></span>
        <div><small>BOOKING FOR</small><strong>{course?.name ?? 'Your course'}</strong></div>
        <b>{vehicleType === 'CAR' ? 'Car' : 'Scooter'} · {duration} min</b>
      </section>

      {feedback && (
        <div className={`learner-book-feedback learner-book-feedback--${feedback.tone}`} role="status">
          {feedback.tone === 'error' ? <AlertTriangle size={17} /> : <Check size={17} />}
          <span>{feedback.text}</span>
          <button aria-label="Dismiss message" onClick={() => setFeedback(null)} type="button"><X size={15} /></button>
        </div>
      )}

      <section className="learner-book-calendar" aria-label="Choose a lesson date">
        <div className="learner-book-section-heading">
          <div><h2>Choose a day</h2><p>{formatDate(localDate(weekStart), { month: 'long', year: 'numeric' })}</p></div>
          <div className="learner-book-week-controls">
            <button aria-label="Previous week" onClick={() => chooseWeek(-1)} type="button"><ChevronLeft size={17} /></button>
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
                onClick={() => { setSelectedDate(date); setFeedback(null) }}
                type="button"
              >
                <span>{formatDay(date)}</span><strong>{parseDate(date).getDate()}</strong>
              </button>
            )
          })}
        </div>
      </section>

      <section className="learner-book-slots">
        <div className="learner-book-section-heading">
          <div><h2>Available times</h2><p>{formatDate(selectedDate, { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
          <div className="learner-book-filters" aria-label="Booking filters">
            <label className="learner-book-filter">
              <input checked={womenOnly} onChange={(event) => setWomenOnly(event.target.checked)} type="checkbox" />
              <span>Woman instructor</span>
            </label>
            <label className="learner-book-filter">
              <input checked={pickup === 'HOME'} onChange={(event) => setPickup(event.target.checked ? 'HOME' : 'SCHOOL')} type="checkbox" />
              <span>Pick-up</span>
            </label>
          </div>
        </div>
        {weeklySlotPreviews.some((preview) => preview.slot) ? (
          <div className="learner-book-slot-list">
            {weeklySlotPreviews.filter((preview) => preview.slot).map((preview) => (
              <button
                className="learner-book-slot"
                key={preview.startTime}
                onClick={() => setSelectedSlot(preview.slot)}
                type="button"
              >
                <span className="learner-book-slot-time"><Clock3 size={15} />{formatTime(preview.startTime)}</span>
                <span className="learner-book-slot-detail"><UserRound size={14} />{preview.slot?.instructor.name}</span>
                <span className="learner-book-slot-open"><i />Available</span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        ) : (
          <p className="learner-book-empty">No available times on this day. Try another date.</p>
        )}
        {mondaySevenFull && selectedDate >= today && (
          <div className="learner-book-waitlist">
            <div><strong>7:00 AM is full</strong><span>Join the waitlist for an early-morning opening.</span></div>
            <button disabled={alreadyWaitlisted} onClick={requestWaitlist} type="button">
              {alreadyWaitlisted ? 'On waitlist' : 'Join waitlist'}
            </button>
          </div>
        )}
        <p className="learner-book-availability-note">Only open {vehicleType.toLowerCase()} slots are shown. Availability is a live demo schedule.</p>
      </section>

      <section className="learner-book-recurring">
        <div className="learner-book-section-heading">
          <div><h2><Repeat2 size={17} /> 5-day recurring</h2><p>Preview weekday availability before booking.</p></div>
        </div>
        <label className="learner-book-recurring-time">
          <span>Start time</span>
          <select onChange={(event) => setRecurringTime(event.target.value)} value={recurringTime}>
            {['07:00', '08:00', '09:00', '10:00', '11:00'].map((time) => <option key={time} value={time}>{formatTime(time)} – {formatTime(`${String(Math.floor((timeInMinutes(time) + duration) / 60) % 24).padStart(2, '0')}:${String((timeInMinutes(time) + duration) % 60).padStart(2, '0')}`)}</option>)}
          </select>
        </label>
        <div className="learner-book-recurring-preview" aria-label="Recurring lesson preview">
          {recurringPreviews.map((preview) => (
            <div className={preview.available ? 'is-available' : 'is-full'} key={preview.date}>
              <span>{formatDay(preview.date)} · {formatDate(preview.date)}</span>
              <strong>{preview.available ? 'Available' : 'Full'}</strong>
            </div>
          ))}
        </div>
        {recurringPreviews.some((preview) => !preview.available) && (
          <p className="learner-book-partial-note"><AlertTriangle size={15} /> Some weekdays are full. Only available sessions will be booked; unavailable days stay unbooked.</p>
        )}
        <button className="learner-book-recurring-action" disabled={!recurringPreviews.some((preview) => preview.available)} onClick={bookRecurringLessons} type="button">
          Book available weekdays
        </button>
      </section>

      <section className="learner-book-upcoming">
        <div className="learner-book-section-heading">
          <div><h2>Upcoming lessons</h2><p>Reschedule or cancel a booked session.</p></div>
          <CalendarDays size={18} />
        </div>
        {upcomingLessons.length ? upcomingLessons.map((lesson) => {
          const instructor = dataQuery.data.instructors.find((item) => item.id === lesson.instructorId)
          return (
            <article className="learner-book-upcoming-row" key={lesson.id}>
              <div><strong>{formatDate(lesson.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatTime(lesson.startTime)}</strong><span>{lesson.durationMinutes} min · {instructor?.name ?? 'Instructor assigned'}</span></div>
              <button onClick={() => startManaging(lesson)} type="button">Manage</button>
            </article>
          )
        }) : <p className="learner-book-empty">No upcoming lessons yet. Choose an available time above to book one.</p>}
      </section>

      {selectedSlot && (
        <div className="learner-book-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedSlot(null) }}>
          <section aria-label="Confirm lesson" aria-modal="true" className="learner-book-sheet" role="dialog">
            <header><div><p>CONFIRM YOUR LESSON</p><h2>{formatDate(selectedSlot.date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2></div><button aria-label="Close confirmation" onClick={() => setSelectedSlot(null)} type="button"><X size={18} /></button></header>
            <div className="learner-book-summary">
              <div><Clock3 size={17} /><span><small>TIME &amp; DURATION</small><strong>{formatTime(selectedSlot.startTime)} · {duration} minutes</strong></span></div>
              <div><UserRound size={17} /><span><small>INSTRUCTOR</small><strong>{selectedSlot.instructor.name}</strong></span></div>
              <div><CarFront size={17} /><span><small>VEHICLE</small><strong>{selectedSlot.vehicle.model}</strong></span></div>
              <div><MapPin size={17} /><span><small>PICK-UP</small><strong>{pickup === 'HOME' ? `Home · ${homePickupLabel}` : 'FirstGear school'}</strong></span></div>
            </div>
            <fieldset className="learner-book-pickup">
              <legend>Pick-up choice</legend>
              <label><input checked={pickup === 'HOME'} onChange={() => setPickup('HOME')} type="radio" /> Home pick-up <small>{homePickupLabel}</small></label>
              <label><input checked={pickup === 'SCHOOL'} onChange={() => setPickup('SCHOOL')} type="radio" /> FirstGear school</label>
            </fieldset>
            <p className="learner-book-quota-note"><Check size={16} /> No quota is used now. One lesson counts after it is completed.</p>
            <button className="learner-book-confirm" onClick={confirmBooking} type="button">Confirm booking</button>
          </section>
        </div>
      )}

      {manageTarget && (
        <div className="learner-book-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setManageTarget(null) }}>
          <section aria-label="Reschedule or cancel lesson" aria-modal="true" className="learner-book-sheet" role="dialog">
            <header><div><p>MANAGE LESSON</p><h2>{formatDate(manageTarget.date, { weekday: 'long', day: 'numeric', month: 'long' })} · {formatTime(manageTarget.startTime)}</h2></div><button aria-label="Close lesson management" onClick={() => setManageTarget(null)} type="button"><X size={18} /></button></header>
            <div className={`learner-book-cutoff${cancellationInsideCutoff ? ' is-warning' : ''}`}>
              <AlertTriangle size={17} />
              <p>{cancellationInsideCutoff
                ? cancellationConsumesQuota
                  ? 'Less than 3 hours remain. Cancelling now deducts 1 lesson from your quota. Rescheduling keeps the lesson and does not deduct quota.'
                  : 'Less than 3 hours remain. This package does not deduct quota for a late cancellation. Rescheduling keeps the lesson and does not deduct quota.'
                : 'Cancel at least 3 hours before the lesson to avoid a late-cancellation quota deduction. Rescheduling keeps the lesson and does not deduct quota.'}</p>
            </div>
            <div className="learner-book-reschedule">
              <label htmlFor="learner-reschedule-slot">Reschedule to an available slot</label>
              <select id="learner-reschedule-slot" onChange={(event) => setRescheduleValue(event.target.value)} value={rescheduleValue}>
                <option value="">Choose a new date and time</option>
                {rescheduleOptions.map(({ slot, value }) => <option key={value} value={value}>{formatDate(slot.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatTime(slot.startTime)} · {slot.instructor.name}</option>)}
              </select>
              <button className="learner-book-confirm" disabled={!rescheduleValue} onClick={confirmReschedule} type="button"><ArrowLeftRight size={16} /> Confirm reschedule</button>
            </div>
            <label className="learner-book-cancel-reason">
              Cancellation reason
              <textarea onChange={(event) => setCancelReason(event.target.value)} placeholder="Tell us why you need to cancel" value={cancelReason} />
            </label>
            <button className="learner-book-cancel" disabled={!cancelReason.trim()} onClick={confirmCancellation} type="button">Cancel lesson{cancellationConsumesQuota ? ' · 1 lesson quota' : ''}</button>
            <p className="learner-book-manage-footnote">Your cancellation is recorded with its time, reason, and quota impact.</p>
          </section>
        </div>
      )}
    </main>
  )
}
