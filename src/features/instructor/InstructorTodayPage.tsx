import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  ClipboardCheck,
  MapPin,
  Navigation,
  NotebookPen,
  Shield,
  UserRound,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { addDays, prettyDate, prettyDateTime, prettyTime, schoolDate, weekday } from '@/lib/time'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { useRoleStore } from '@/stores/roleStore'
import type { FleetVehicle, Learner, Lesson, LessonStatus } from '@/types/domain'
import '@/styles/instructor-today.css'

type RouteLesson = Lesson & { learner?: Learner; vehicle?: FleetVehicle; address: string }

const shiftLabels = { MORNING: 'Morning shift', EVENING: 'Evening shift', SPLIT: 'Split shift' }
const statusText: Record<LessonStatus, string> = {
  BOOKED: 'Upcoming lesson', IN_PROGRESS: 'Lesson in progress', COMPLETED: 'Lesson completed', CANCELLED: 'Lesson cancelled', NO_SHOW: 'Learner did not attend',
}
const initials = (name: string) => name.split(' ').map((part) => part[0]).slice(0, 2).join('')
const getMapUrl = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`

export default function InstructorTodayPage() {
  const user = useRoleStore((state) => state.user)
  const today = schoolDate()
  // Yesterday stays, for a scorecard left open.
  const dates = Array.from({ length: 7 }, (_, index) => addDays(today, index - 1))
  const week = useQuery({
    queryKey: ['instructor-days', today],
    queryFn: async () => {
      // The server only returns the signed-in instructor's own bookings and learners.
      const [lessons, learners, vehicles, instructors, impacts] = await Promise.all([
        api.getLessons(dates[0], dates[6]), api.getLearners(), api.getFleet(), api.getInstructors(), api.getImpactAlerts(),
      ])
      const instructor = instructors.find((item) => item.id === lessons[0]?.instructorId)
      return {
        instructor, impacts: impacts.filter((alert) => !alert.outcome), vehicles,
        lessons: lessons.map((lesson): RouteLesson => {
          const learner = learners.find((item) => item.id === lesson.learnerId)
          return {
            ...lesson, learner, vehicle: vehicles.find((item) => item.id === lesson.vehicleId),
            address: lesson.pickupMode === 'HOME' ? lesson.pickupAddress ?? learner?.area ?? 'Home' : 'FirstGear school',
          }
        }).sort((left, right) => left.startAt.localeCompare(right.startAt)),
      }
    },
    refetchInterval: 60_000,
  })
  const review = useMutation({ mutationFn: ({ id, outcome }: { id: string; outcome: 'CONFIRMED' | 'FALSE_ALARM' }) => api.reviewImpact(id, outcome) })
  const [activeDate, setActiveDate] = useState(today)
  const [selectedLesson, setSelectedLesson] = useState<RouteLesson | null>(null)

  if (!week.data) return <PageQueryState
    className="instructor-today-page"
    error={week.error}
    errorTitle="Could not load today’s schedule"
    isPending={week.isPending}
    loadingLabel="Loading your day"
    onRetry={() => { void week.refetch() }}
  />

  const { instructor, lessons, impacts, vehicles } = week.data
  const routeLessons = lessons.filter((lesson) => lesson.date === activeDate)
  const nextLesson = routeLessons.find((lesson) => lesson.status === 'BOOKED' || lesson.status === 'IN_PROGRESS')
  const isOff = instructor?.weeklyOffDays.includes(weekday(activeDate))

  return (
    <main className="instructor-today-page">
      <header className="instructor-today-header">
        <div><p className="instructor-today-eyebrow">YOUR SHIFT</p><h1>Good to see you, {user?.full_name.split(' ')[0]}</h1><p>{prettyDate(activeDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        {instructor && <span className="instructor-shift-pill"><i />{isOff ? 'Weekly off day' : 'Working day'}</span>}
      </header>

      <section className="instructor-shift-card" aria-label="Shift details">
        <div className="instructor-shift-main"><span className="instructor-shift-icon"><Clock3 size={17} /></span><div><strong>{instructor ? shiftLabels[instructor.shiftType] : 'No lessons in these days'}</strong><small>{instructor ? 'Set by the office' : 'The office books your lessons'}</small></div></div>
        <div className="instructor-shift-stats"><span><strong>{routeLessons.length}</strong> lessons</span><i /><span><strong>{routeLessons.filter((lesson) => lesson.status === 'COMPLETED').length}</strong> completed</span></div>
      </section>

      {impacts.map((alert) => <section className="instructor-profile-section" key={alert.id} role="alert">
        <header><div className="instructor-profile-section-icon"><AlertTriangle size={15} /></div><div><h3>Was there an impact?{alert.is_simulated ? ' (simulated)' : ''}</h3><span>{vehicles.find((item) => item.id === alert.vehicle_id)?.registration ?? 'Your vehicle'} · {prettyDateTime(alert.occurred_at)} · {alert.g_force} g</span></div></header>
        <p>Confirming tells the learner’s family. If anyone is hurt, call emergency services first.</p>
        <div className="instructor-private-actions">
          <button type="button" disabled={review.isPending} onClick={() => review.mutate({ id: alert.id, outcome: 'FALSE_ALARM' })}>False alarm</button>
          <button type="button" disabled={review.isPending} onClick={() => review.mutate({ id: alert.id, outcome: 'CONFIRMED' })}>Confirm impact</button>
        </div>
      </section>)}
      {review.error && <p role="alert">{review.error.message}</p>}

      <section className="instructor-date-section" aria-label="Choose a day">
        <header><div><h2>Your days</h2><p>{prettyDate(today, { month: 'long', year: 'numeric' })}</p></div><CalendarDays size={17} /></header>
        <div className="instructor-date-strip">{dates.map((date) => {
          const count = lessons.filter((lesson) => lesson.date === date).length
          return <button type="button" className={`instructor-date-button${date === activeDate ? ' is-selected' : ''}${date === today ? ' is-today' : ''}`} key={date} aria-pressed={date === activeDate} onClick={() => setActiveDate(date)}>
            <span>{date === today ? 'Today' : prettyDate(date, { weekday: 'short' })}</span><strong>{prettyDate(date, { day: 'numeric' })}</strong><i aria-label={`${count} scheduled lessons`}>{count || ''}</i>
          </button>
        })}</div>
      </section>

      {nextLesson && <button type="button" className="instructor-next-card" onClick={() => setSelectedLesson(nextLesson)}>
        <span className="instructor-next-flag"><Navigation size={13} />NEXT LESSON</span>
        <div className="instructor-next-details"><span className="instructor-next-time">{prettyTime(nextLesson.startTime)}</span><div><strong>{nextLesson.learner?.name ?? 'Learner'}</strong><span>{nextLesson.vehicle?.model} · {nextLesson.durationMinutes} min</span><LessonStatusBadge status={nextLesson.status} compact /></div><ChevronRight size={18} /></div>
        <div className="instructor-next-address"><MapPin size={14} /><span>{nextLesson.address}</span></div>
      </button>}

      <section className="instructor-timeline-section">
        <header className="instructor-section-heading"><div><p className="instructor-today-eyebrow">YOUR ROUTE</p><h2>{activeDate === today ? 'Today’s lessons' : 'Lessons'}</h2></div><span>{routeLessons.length} stops</span></header>
        {routeLessons.length ? <div className="instructor-timeline">{routeLessons.map((lesson) => {
          const isNext = lesson.id === nextLesson?.id
          const name = lesson.learner?.name ?? 'Learner'
          return <article className={`instructor-lesson${isNext ? ' is-next' : ''}${lesson.status === 'COMPLETED' ? ' is-completed' : ''}`} key={lesson.id}>
            <div className="instructor-lesson-time"><strong>{prettyTime(lesson.startTime)}</strong><small>{lesson.durationMinutes} min</small></div>
            <span className="instructor-timeline-marker" aria-hidden="true">{lesson.status === 'COMPLETED' ? <Check size={12} /> : null}</span>
            <div className="instructor-lesson-card">
              <button type="button" className="instructor-learner-button" onClick={() => setSelectedLesson(lesson)}>
                <span className="instructor-learner-avatar">{initials(name)}</span>
                <span><strong>{name}</strong><small>{isNext && lesson.status === 'BOOKED' ? 'Next lesson' : statusText[lesson.status]}</small><LessonStatusBadge status={lesson.status} compact /></span>
                <ChevronRight size={17} />
              </button>
              <div className="instructor-lesson-vehicle"><span className="instructor-vehicle-symbol">{lesson.vehicle?.type === 'SCOOTER' ? '2W' : 'CAR'}</span><div><strong>{lesson.vehicle?.model}</strong><small>{lesson.vehicle?.registration}</small></div></div>
              <div className="instructor-pickup-row"><MapPin size={15} /><span>{lesson.address}</span>{lesson.pickupMode === 'HOME' && <a href={getMapUrl(lesson.address)} target="_blank" rel="noreferrer" aria-label={`Open map for ${name} pickup`}><ArrowUpRight size={15} /><span>Map</span></a>}</div>
            </div>
          </article>
        })}</div> : <div className="instructor-empty-route"><CalendarDays size={21} /><strong>No lessons scheduled</strong><span>New bookings appear here on their own.</span></div>}
      </section>

      {selectedLesson && <LearnerQuickProfile key={selectedLesson.id} lesson={selectedLesson} onClose={() => setSelectedLesson(null)} />}
    </main>
  )
}

function LearnerQuickProfile({ lesson, onClose }: { lesson: RouteLesson; onClose: () => void }) {
  const profile = useQuery({
    queryKey: ['learner-quick-profile', lesson.learnerId],
    queryFn: async () => {
      const [progress, scorecards] = await Promise.all([api.getProgress(lesson.learnerId), api.getScorecards(lesson.learnerId)])
      const latest = [...scorecards].sort((left, right) => right.start_at.localeCompare(left.start_at))
      return { progress, publicNote: latest.find((card) => card.public_note), internalNote: latest.find((card) => card.internal_note) }
    },
  })
  const [note, setNote] = useState('')
  const signOff = useMutation({ mutationFn: (enrollmentId: string) => api.signOffCourse(enrollmentId, note.trim() || null) })

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const progress = profile.data?.progress
  const percent = Math.round(progress?.practical_progress_percentage ?? 0)

  return <div className="instructor-sheet-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="instructor-quick-sheet" role="dialog" aria-modal="true" aria-labelledby="instructor-profile-name">
      <div className="instructor-sheet-grab" />
      <header className="instructor-sheet-header"><div><p className="instructor-today-eyebrow">LEARNER QUICK PROFILE</p><h2 id="instructor-profile-name">{lesson.learner?.name ?? 'Learner'}</h2><span><MapPin size={13} />{lesson.address}</span></div><button type="button" aria-label="Close learner profile" onClick={onClose}><X size={18} /></button></header>
      <div className="instructor-profile-scroll">
        {profile.isPending && <LoadingSkeleton lines={4} />}
        {profile.error && <p role="alert">{profile.error.message}</p>}
        {progress && <section className="instructor-profile-progress" aria-label="Learner progress summary">
          <div className="instructor-profile-progress-heading"><span><UserRound size={15} />COURSE PROGRESS</span><strong>{progress.completed_lessons} / {progress.total_allocated_lessons} lessons</strong></div>
          <div className="instructor-progress-track" role="progressbar" aria-label="Lesson progress" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%` }} /></div>
          <div className="instructor-progress-meta"><span>{progress.package_name ?? 'No course yet'}</span><span>{lesson.lessonType === 'TRIAL' ? 'Trial lesson' : `${progress.remaining_lessons} left`}</span></div>
        </section>}

        {profile.data && <>
          <section className="instructor-profile-section">
            <header><div className="instructor-profile-section-icon"><NotebookPen size={15} /></div><div><h3>Last public note</h3><span>{profile.data.publicNote ? `Shared with learner · ${prettyDate(profile.data.publicNote.start_at)}` : 'Shared with learner'}</span></div></header>
            <p className="instructor-public-note">{profile.data.publicNote?.public_note ?? 'No note yet.'}</p>
          </section>
          <section className="instructor-profile-section instructor-private-section">
            <header><div className="instructor-profile-section-icon"><Shield size={15} /></div><div><h3>Last internal note <span className="instructor-private-label">PRIVATE</span></h3><span>Only for instructors and the office. Write it on the scorecard.</span></div></header>
            <p className="instructor-public-note">{profile.data.internalNote?.internal_note ?? 'No note yet.'}</p>
          </section>
        </>}

        <section className="instructor-profile-session"><Clock3 size={14} /><span>{prettyDateTime(lesson.startAt)} · {lesson.durationMinutes} min session</span></section>
        <Link className="instructor-profile-session" to={`/instructor/scorecard/${lesson.lessonId}`}><ClipboardCheck size={14} /><span>Open lesson and scorecard</span></Link>

        {lesson.enrollmentId && progress?.remaining_lessons === 0 && <section className="instructor-profile-section">
          <header><div className="instructor-profile-section-icon"><Award size={15} /></div><div><h3>Course sign-off</h3><span>Lets the learner share their driving passport. It cannot be undone.</span></div></header>
          {signOff.isSuccess ? <p role="status">Course signed off.</p> : <>
            <label className="instructor-private-note-label" htmlFor="sign-off-note">Public note <small>Optional</small></label>
            <textarea id="sign-off-note" value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={1000} />
            {signOff.error && <p role="alert">{signOff.error.message}</p>}
            <div className="instructor-private-actions"><span>Shown on the passport</span><button type="button" disabled={signOff.isPending} onClick={() => { if (lesson.enrollmentId) signOff.mutate(lesson.enrollmentId) }}>Sign off course</button></div>
          </>}
        </section>}
      </div>
    </section>
  </div>
}
