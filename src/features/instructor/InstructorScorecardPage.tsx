import { useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Info,
  LockKeyhole,
  MessageSquareText,
  Play,
  QrCode,
  ScanLine,
  ShieldCheck,
  Square,
  Star,
  UserRound,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { Can } from '@/components/shared/Can'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { demoInstructorId } from '@/lib/permissions'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import { useLessonStatusStore } from '@/stores/lessonStatusStore'
import { useLessonProgressStore } from '@/stores/lessonProgressStore'
import type { MockLearner, MockVehicle } from '@/mocks/types'
import '@/styles/instructor-scorecard.css'

type SkillRating = Record<string, number>

const skills = [
  { id: 'reverse-parking', label: 'Reverse parking', detail: 'Positioning, control, and checks' },
  { id: 'hill-start', label: 'Hill start', detail: 'Clutch balance and safe launch' },
  { id: 'clutch-control', label: 'Clutch control', detail: 'Smooth starts and gear changes' },
  { id: 'lane-discipline', label: 'Lane discipline', detail: 'Position, signals, and awareness' },
  { id: 'mirror-checks', label: 'Mirror checks', detail: 'Regular observation and blind spots' },
  { id: 'traffic-awareness', label: 'Traffic awareness', detail: 'Hazard anticipation and decisions' },
]

const emptyLearners: MockLearner[] = []
const emptyVehicles: MockVehicle[] = []

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${date}T12:00:00`))
}

function formatTime(date: Date) {
  return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(date)
}

function initials(name: string) {
  return name.split(' ').map((part) => part[0]).slice(0, 2).join('')
}

export default function InstructorScorecardPage() {
  const { lessonId } = useParams()
  const lessonsQuery = useQuery({
    queryKey: ['instructor-scorecard-lessons', demoInstructorId],
    queryFn: async () => (await api.getCurrentWeekLessons()).filter((item) => item.instructorId === demoInstructorId),
    staleTime: 30_000,
  })
  const learnersQuery = useQuery({
    queryKey: ['instructor-scorecard-learners', demoInstructorId],
    queryFn: async () => {
      const lessons = (await api.getCurrentWeekLessons()).filter((item) => item.instructorId === demoInstructorId)
      const learnerIds = new Set(lessons.map((item) => item.learnerId))
      return (await api.getLearners()).filter((item) => learnerIds.has(item.id))
    },
    staleTime: 30_000,
  })
  const vehiclesQuery = useQuery({
    queryKey: ['instructor-scorecard-vehicles', demoInstructorId],
    queryFn: async () => {
      const lessons = (await api.getCurrentWeekLessons()).filter((item) => item.instructorId === demoInstructorId)
      const vehicleIds = new Set(lessons.map((item) => item.vehicleId))
      return (await api.getVehicles()).filter((item) => vehicleIds.has(item.id))
    },
    staleTime: 30_000,
  })
  const todayQuery = useQuery({ queryKey: ['instructor-scorecard-date'], queryFn: api.getToday, staleTime: 30_000 })
  const [ratings, setRatings] = useState<SkillRating>({})
  const [sharedNote, setSharedNote] = useState('')
  const [internalNote, setInternalNote] = useState('')
  const [otp, setOtp] = useState('')
  const [success, setSuccess] = useState('')
  const [otpMessage, setOtpMessage] = useState('')
  const [transitionError, setTransitionError] = useState('')
  const saveSharedScorecard = useLessonProgressStore((state) => state.saveSharedScorecard)

  const lessons = useLessonsWithStatus(lessonsQuery.data)
  const statusEvents = useLessonStatusStore((state) => state.events)
  const transitionLesson = useLessonStatusStore((state) => state.transitionLesson)
  const learners = learnersQuery.data ?? emptyLearners
  const vehicles = vehiclesQuery.data ?? emptyVehicles
  const today = todayQuery.data ?? localDate()
  const lesson = useMemo(() => {
    if (lessonId) return lessons.find((item) => item.id === lessonId)
    return lessons.find((item) => item.date === today && (item.status === 'BOOKED' || item.status === 'IN_PROGRESS'))
      ?? lessons.find((item) => item.status === 'BOOKED' || item.status === 'IN_PROGRESS')
      ?? lessons[0]
  }, [lessonId, lessons, today])
  const learner = lesson ? learners.find((item) => item.id === lesson.learnerId) : undefined
  const vehicle = lesson ? vehicles.find((item) => item.id === lesson.vehicleId) : undefined
  const isPending = lessonsQuery.isPending || learnersQuery.isPending || vehiclesQuery.isPending || todayQuery.isPending
  const isError = lessonsQuery.isError || learnersQuery.isError || vehiclesQuery.isError || todayQuery.isError
  const error = lessonsQuery.error ?? learnersQuery.error ?? vehiclesQuery.error ?? todayQuery.error
  const allSkillsRated = skills.every((skill) => ratings[skill.id] !== undefined)
  const lessonEvents = useMemo(
    () => statusEvents.filter((event) => event.lessonId === lesson?.id),
    [lesson?.id, statusEvents],
  )
  const startedAt = lessonEvents.find((event) => event.toStatus === 'IN_PROGRESS')?.at
  const endedAt = lessonEvents.find((event) => event.toStatus === 'COMPLETED')?.at

  const missingData = !lessonsQuery.data || !learnersQuery.data || !vehiclesQuery.data || !todayQuery.data
  const pageState = (isPending || isError || missingData) && <PageQueryState
    className="instructor-scorecard-page"
    error={isError || missingData ? error ?? new Error('Scorecard data is unavailable.') : undefined}
    errorTitle="Could not load scorecard data"
    isPending={isPending}
    loadingLabel="Loading lesson scorecard"
    onRetry={() => { void Promise.all([lessonsQuery.refetch(), learnersQuery.refetch(), vehiclesQuery.refetch(), todayQuery.refetch()]) }}
  />
  if (pageState) return pageState
  if (!lessonId && !lesson) return <main className="instructor-scorecard-page"><EmptyState description="There are no upcoming lessons available to score." title="No lesson available" /></main>
  if (lessonId && !lesson) return <main className="instructor-scorecard-page"><PermissionDenied description="This lesson is not assigned to the active instructor account." title="Lesson access restricted" /></main>
  if (!lesson || !learner || !vehicle) return <PageQueryState className="instructor-scorecard-page" error={new Error('The learner or vehicle for this lesson could not be found.')} errorTitle="Incomplete lesson data" isPending={false} loadingLabel="Loading lesson scorecard" onRetry={() => { void Promise.all([lessonsQuery.refetch(), learnersQuery.refetch(), vehiclesQuery.refetch(), todayQuery.refetch()]) }} />
  const activeLesson = lesson
  const learnerName = learner.name

  function startLesson() {
    const result = transitionLesson(activeLesson.id, activeLesson.status, 'IN_PROGRESS', {
      actor: 'Instructor · FirstGear team',
      entityLabel: `${learnerName} · ${activeLesson.date} ${activeLesson.startTime}`,
      relatedEntityIds: [activeLesson.learnerId],
    })
    if (!result.ok) {
      setTransitionError(result.error)
      return
    }
    setTransitionError('')
    setSuccess('')
  }

  function endLesson() {
    const result = transitionLesson(activeLesson.id, activeLesson.status, 'COMPLETED', {
      actor: 'Instructor · FirstGear team',
      entityLabel: `${learnerName} · ${activeLesson.date} ${activeLesson.startTime}`,
      relatedEntityIds: [activeLesson.learnerId],
    })
    if (!result.ok) {
      setTransitionError(result.error)
      return
    }
    setTransitionError('')
  }

  function setRating(skillId: string, value: number) {
    setRatings((current) => ({ ...current, [skillId]: value }))
  }

  function submitScorecard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activeLesson.status !== 'COMPLETED' || !allSkillsRated) return
    saveSharedScorecard({
      lessonId: activeLesson.id,
      learnerId: activeLesson.learnerId,
      date: activeLesson.date,
      instructorId: activeLesson.instructorId,
      skills: skills.map((skill) => ({ id: skill.id, label: skill.label, rating: ratings[skill.id] })),
      publicNote: sharedNote.trim(),
    })
    setSuccess(`Scorecard submitted for ${learnerName}. Shared notes are ready for learner and parent.`)
    setOtpMessage(otp.length === 4 ? '4-digit proof code added to this demo scorecard.' : '')
  }

  function updateOtp(value: string) {
    setOtp(value.replace(/\D/g, '').slice(0, 4))
    setOtpMessage('')
  }

  return (
    <main className="instructor-scorecard-page">
      <header className="instructor-scorecard-heading">
        <div><p className="instructor-scorecard-eyebrow">LESSON RECORD</p><h1>Lesson scorecard</h1><p>{formatDate(lesson.date)} · {lesson.startTime}</p></div>
        <LessonStatusBadge status={lesson.status} />
      </header>

      <section className="instructor-scorecard-lesson">
        <div className="instructor-scorecard-learner">
          <span className="instructor-scorecard-avatar">{initials(learner.name)}</span>
          <div><small>LEARNER</small><strong>{learner.name}</strong><span>{learner.area} · {learner.status === 'ENROLLED' ? 'Enrolled' : 'Trial learner'}</span></div>
          <ChevronRight size={17} />
        </div>
        <div className="instructor-scorecard-vehicle">
          <span className="instructor-scorecard-vehicle-icon">CAR</span><div><strong>{vehicle.model}</strong><small>{vehicle.registration}</small></div>
          <span className="instructor-scorecard-duration"><Clock3 size={12} />{lesson.durationMinutes} min</span>
        </div>
        <div className="instructor-session-control">
          {lesson.status === 'BOOKED' && <Can action="lesson.start"><button type="button" className="instructor-session-start" onClick={startLesson}><Play size={16} fill="currentColor" />Start lesson</button></Can>}
          {lesson.status === 'IN_PROGRESS' && <><span className="instructor-session-clock"><i />Started {startedAt ? formatTime(new Date(startedAt)) : ''}</span><Can action="lesson.complete"><button type="button" className="instructor-session-end" onClick={endLesson}><Square size={14} fill="currentColor" />End lesson</button></Can></>}
          {lesson.status === 'COMPLETED' && <span className="instructor-session-ended"><CheckCircle2 size={16} />Lesson completed {endedAt ? `at ${formatTime(new Date(endedAt))}` : ''}</span>}
          {(lesson.status === 'CANCELLED' || lesson.status === 'NO_SHOW') && <span className="instructor-session-ended">This lesson cannot be started or scored.</span>}
        </div>
      </section>

      {transitionError && <p className="instructor-scorecard-submit-hint" role="alert">{transitionError}</p>}
      <form className="instructor-scorecard-form" onSubmit={submitScorecard}>
        <section className="instructor-skills-card" aria-labelledby="instructor-skills-title">
          <header><div><p className="instructor-scorecard-eyebrow">PRACTICE ASSESSMENT</p><h2 id="instructor-skills-title">Driving skills</h2><p>Tap a score for each skill practiced today.</p></div><span className="instructor-skills-count">{Object.keys(ratings).length}/{skills.length}</span></header>
          <div className="instructor-skills-list">{skills.map((skill) => (
            <article className="instructor-skill-row" key={skill.id}>
              <div><strong>{skill.label}</strong><small>{skill.detail}</small></div>
              <div className="instructor-skill-rating" role="group" aria-label={`${skill.label} rating`}>
                {[1, 2, 3, 4, 5].map((rating) => <button type="button" key={rating} aria-label={`${skill.label}: ${rating} ${rating === 1 ? 'star' : 'stars'}`} aria-pressed={ratings[skill.id] === rating} className={ratings[skill.id] !== undefined && rating <= ratings[skill.id] ? 'is-selected' : ''} onClick={() => setRating(skill.id, rating)}><Star size={16} fill={ratings[skill.id] !== undefined && rating <= ratings[skill.id] ? 'currentColor' : 'none'} /></button>)}
              </div>
            </article>
          ))}</div>
          <div className="instructor-rating-scale"><span>Needs practice</span><span>Confident</span></div>
        </section>

        <section className="instructor-scorecard-notes">
          <header><MessageSquareText size={16} /><div><h2>Lesson notes</h2><p>Keep learner-facing and private feedback separate.</p></div></header>
          <label className="instructor-note-field instructor-note-field--shared" htmlFor="scorecard-shared-note">
            <span>Shared with learner &amp; parent</span><small>This note can be viewed by the learner and their parent.</small>
            <textarea id="scorecard-shared-note" value={sharedNote} onChange={(event) => setSharedNote(event.target.value)} rows={4} maxLength={700} placeholder="Summarize what went well and what to practice next…" />
          </label>
          <Can action="note.internal.write"><label className="instructor-note-field instructor-note-field--private" htmlFor="scorecard-internal-note">
            <span><LockKeyhole size={13} />Internal – instructor only</span><small>Private to the instructor team. Not shared with the learner or parent.</small>
            <textarea id="scorecard-internal-note" value={internalNote} onChange={(event) => setInternalNote(event.target.value)} rows={3} maxLength={700} placeholder="Add private coaching context or follow-up…" />
          </label></Can>
        </section>

        <section className="instructor-proof-card" aria-labelledby="proof-lesson-title">
          <header><div><span className="instructor-proof-icon"><ShieldCheck size={16} /></span><div><h2 id="proof-lesson-title">Proof of lesson</h2><p>Optional verification for this session.</p></div></div><span className="instructor-phase-tag"><Info size={11} />PHASE 2</span></header>
          <div className="instructor-proof-options">
            <label className="instructor-otp-field" htmlFor="lesson-otp"><span>4-digit learner OTP</span><small>Enter the code shared by the learner.</small><input id="lesson-otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4}" placeholder="0000" value={otp} onChange={(event) => updateOtp(event.target.value)} /></label>
            <div className="instructor-qr-placeholder"><QrCode size={21} /><div><strong>QR scan</strong><small>Camera verification placeholder</small></div><span>PHASE 2</span></div>
          </div>
          <p className="instructor-proof-disclaimer"><ScanLine size={13} />OTP validation and QR scanning are planned for Phase 2 and are not active.</p>
        </section>

        {otpMessage && <p className="instructor-otp-note" role="status">{otpMessage}</p>}
        <button type="submit" className="instructor-scorecard-submit" disabled={lesson.status !== 'COMPLETED' || !allSkillsRated}><Check size={17} />Submit scorecard</button>
        {lesson.status !== 'COMPLETED' && <p className="instructor-scorecard-submit-hint">{lesson.status === 'IN_PROGRESS' ? 'End the lesson to submit its scorecard.' : lesson.status === 'BOOKED' ? 'Start and end the lesson to submit its scorecard.' : 'This lesson is closed and cannot be scored.'}</p>}
        {lesson.status === 'COMPLETED' && !allSkillsRated && <p className="instructor-scorecard-submit-hint">Rate all {skills.length} skills before submitting.</p>}
      </form>

      {success && <div className="instructor-scorecard-toast" role="status"><CheckCircle2 size={17} /><span>{success}</span><button type="button" aria-label="Dismiss success message" onClick={() => setSuccess('')}><X size={15} /></button></div>}
      <p className="instructor-scorecard-demo-note"><UserRound size={12} />Lesson start/end, notes, ratings, and proof inputs are demo-only.</p>
    </main>
  )
}
