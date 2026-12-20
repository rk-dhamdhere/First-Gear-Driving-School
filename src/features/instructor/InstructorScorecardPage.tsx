import { useState, type FormEvent } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, CheckCircle2, Clock3, LockKeyhole, MessageSquareText, Play, ShieldCheck, Square, Star } from 'lucide-react'
import { api } from '@/lib/api'
import { prettyDate, prettyTime } from '@/lib/time'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageQueryState } from '@/components/shared/PageQueryState'
import type { Lesson } from '@/types/domain'
import '@/styles/instructor-scorecard.css'

// The server keeps skill names in lower case, so each id is the name it stores.
const skills = [
  { id: 'reverse parking', label: 'Reverse parking', detail: 'Positioning, control, and checks' },
  { id: 'hill start', label: 'Hill start', detail: 'Clutch balance and safe launch' },
  { id: 'clutch control', label: 'Clutch control', detail: 'Smooth starts and gear changes' },
  { id: 'lane discipline', label: 'Lane discipline', detail: 'Position, signals, and awareness' },
  { id: 'mirror checks', label: 'Mirror checks', detail: 'Regular observation and blind spots' },
  { id: 'traffic awareness', label: 'Traffic awareness', detail: 'Hazard anticipation and decisions' },
]

const initials = (name: string) => name.split(' ').map((part) => part[0]).slice(0, 2).join('')

export default function InstructorScorecardPage() {
  const { lessonId } = useParams()
  const query = useQuery({
    queryKey: ['instructor-scorecard', lessonId],
    queryFn: async () => {
      const lessons = (await api.getUpcomingLessons()).sort((left, right) => left.startAt.localeCompare(right.startAt))
      const lesson = lessonId
        ? lessons.find((item) => item.lessonId === lessonId)
        : lessons.find((item) => item.status === 'IN_PROGRESS') ?? lessons.find((item) => item.status === 'BOOKED' && Date.parse(item.endAt) > Date.now()) ?? lessons.findLast((item) => item.status === 'COMPLETED')
      if (!lesson) return null
      const [learners, vehicles, scorecards] = await Promise.all([api.getLearners(), api.getFleet(), api.getScorecards(lesson.learnerId)])
      return {
        lesson, learner: learners.find((item) => item.id === lesson.learnerId), vehicle: vehicles.find((item) => item.id === lesson.vehicleId),
        scorecard: scorecards.find((item) => item.lesson_id === lesson.lessonId),
      }
    },
  })

  if (query.data === undefined) return <PageQueryState
    className="instructor-scorecard-page"
    error={query.error}
    errorTitle="Could not load scorecard data"
    isPending={query.isPending}
    loadingLabel="Loading lesson scorecard"
    onRetry={() => { void query.refetch() }}
  />
  if (!query.data) return <main className="instructor-scorecard-page"><EmptyState description={lessonId ? 'This lesson is not one of yours from this week or the next three.' : 'You have no lesson to score this week or in the next three.'} title="No lesson available" /></main>
  const { lesson, learner, vehicle, scorecard } = query.data
  // Fixes the lesson in the URL. Otherwise ending it would jump to the next one and lose the ratings.
  if (!lessonId) return <Navigate replace to={`/instructor/scorecard/${lesson.lessonId}`} />
  const name = learner?.name ?? 'Learner'

  return (
    <main className="instructor-scorecard-page">
      <header className="instructor-scorecard-heading">
        <div><p className="instructor-scorecard-eyebrow">LESSON RECORD</p><h1>Lesson scorecard</h1><p>{prettyDate(lesson.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {prettyTime(lesson.startTime)}</p></div>
        <LessonStatusBadge status={lesson.status} />
      </header>

      <section className="instructor-scorecard-lesson">
        <div className="instructor-scorecard-learner">
          <span className="instructor-scorecard-avatar">{initials(name)}</span>
          <div><small>LEARNER</small><strong>{name}</strong><span>{learner?.area} · {lesson.lessonType === 'TRIAL' ? 'Trial lesson' : 'Enrolled'}</span></div>
        </div>
        <div className="instructor-scorecard-vehicle">
          <span className="instructor-scorecard-vehicle-icon">{vehicle?.type === 'SCOOTER' ? '2W' : 'CAR'}</span><div><strong>{vehicle?.model}</strong><small>{vehicle?.registration}</small></div>
          <span className="instructor-scorecard-duration"><Clock3 size={12} />{lesson.durationMinutes} min</span>
        </div>
        {lesson.status === 'COMPLETED' && <div className="instructor-session-control"><span className="instructor-session-ended"><CheckCircle2 size={16} />Lesson completed</span></div>}
      </section>

      {(lesson.status === 'BOOKED' || lesson.status === 'IN_PROGRESS') && <ProofCard key={lesson.status} lesson={lesson} />}
      <ScorecardForm key={lesson.lessonId} lesson={lesson} name={name} saved={scorecard} />
    </main>
  )
}

/** The learner reads out a code from their phone; it starts or ends the lesson. */
function ProofCard({ lesson }: { lesson: Lesson }) {
  const isStart = lesson.status === 'BOOKED'
  const [code, setCode] = useState('')
  const [odometer, setOdometer] = useState('')
  const verify = useMutation({
    mutationFn: () => api.verifyProof(lesson.lessonId, isStart ? 'START' : 'END', code, odometer ? Number(odometer) : null),
    onError: () => setCode(''),
  })
  return <form className="instructor-proof-card" aria-labelledby="proof-lesson-title" onSubmit={(event) => { event.preventDefault(); verify.mutate() }}>
    <header><div><span className="instructor-proof-icon"><ShieldCheck size={16} /></span><div><h2 id="proof-lesson-title">{isStart ? 'Start the lesson' : 'End the lesson'}</h2><p>The learner opens this lesson in their app and reads you the code. {isStart && 'It works from 15 minutes before the start.'}</p></div></div></header>
    <div className="instructor-proof-options">
      <label className="instructor-otp-field" htmlFor="lesson-otp"><span>4-digit learner code</span><small>Valid for 5 minutes.</small><input id="lesson-otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4}" placeholder="0000" required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
      <label className="instructor-otp-field" htmlFor="lesson-odometer"><span>Odometer (km)</span><small>Optional. Both readings give the distance driven.</small><input id="lesson-odometer" inputMode="numeric" pattern="[0-9]*" placeholder="Reading now" value={odometer} onChange={(event) => setOdometer(event.target.value.replace(/\D/g, '').slice(0, 7))} /></label>
    </div>
    {verify.error && <p className="instructor-scorecard-submit-hint" role="alert">{verify.error.message}</p>}
    <div className="instructor-session-control">
      <button type="submit" className={isStart ? 'instructor-session-start' : 'instructor-session-end'} disabled={code.length !== 4 || verify.isPending}>{isStart ? <Play size={16} fill="currentColor" /> : <Square size={14} fill="currentColor" />}{isStart ? 'Start lesson' : 'End lesson'}</button>
    </div>
    <p className="instructor-proof-disclaimer">No phone? The office can start or end the lesson without a code.</p>
  </form>
}

function ScorecardForm({ lesson, name, saved }: {
  lesson: Lesson
  name: string
  saved?: { skill_ratings: Record<string, number>; public_note: string | null; internal_note?: string | null }
}) {
  const [ratings, setRatings] = useState<Record<string, number>>(saved?.skill_ratings ?? {})
  const [sharedNote, setSharedNote] = useState(saved?.public_note ?? '')
  const [internalNote, setInternalNote] = useState(saved?.internal_note ?? '')
  const save = useMutation({
    mutationFn: () => api.saveScorecard(lesson.lessonId, { skill_ratings: ratings, public_note: sharedNote.trim() || null, internal_note: internalNote.trim() || null }),
  })
  const canScore = lesson.status === 'IN_PROGRESS' || lesson.status === 'COMPLETED'
  const ratedCount = Object.keys(ratings).length

  function submitScorecard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    save.mutate()
  }

  return <form className="instructor-scorecard-form" onSubmit={submitScorecard}>
    <section className="instructor-skills-card" aria-labelledby="instructor-skills-title">
      <header><div><p className="instructor-scorecard-eyebrow">PRACTICE ASSESSMENT</p><h2 id="instructor-skills-title">Driving skills</h2><p>Score the skills practised today. Leave out the rest.</p></div><span className="instructor-skills-count">{ratedCount} rated</span></header>
      <div className="instructor-skills-list">{skills.map((skill) => (
        <article className="instructor-skill-row" key={skill.id}>
          <div><strong>{skill.label}</strong><small>{skill.detail}</small></div>
          <div className="instructor-skill-rating" role="group" aria-label={`${skill.label} rating`}>
            {[1, 2, 3, 4, 5].map((rating) => {
              const isSelected = rating <= (ratings[skill.id] ?? 0)
              return <button type="button" key={rating} aria-label={`${skill.label}: ${rating} ${rating === 1 ? 'star' : 'stars'}`} aria-pressed={ratings[skill.id] === rating} className={isSelected ? 'is-selected' : ''} onClick={() => setRatings({ ...ratings, [skill.id]: rating })}><Star size={16} fill={isSelected ? 'currentColor' : 'none'} /></button>
            })}
          </div>
        </article>
      ))}</div>
      <div className="instructor-rating-scale"><span>Needs practice</span><span>Confident</span></div>
    </section>

    <section className="instructor-scorecard-notes">
      <header><MessageSquareText size={16} /><div><h2>Lesson notes</h2><p>Keep learner-facing and private feedback separate.</p></div></header>
      <label className="instructor-note-field instructor-note-field--shared" htmlFor="scorecard-shared-note">
        <span>Shared with learner &amp; parent</span><small>This note can be viewed by the learner and their parent.</small>
        <textarea id="scorecard-shared-note" value={sharedNote} onChange={(event) => setSharedNote(event.target.value)} rows={4} maxLength={1000} placeholder="Summarize what went well and what to practice next…" />
      </label>
      <label className="instructor-note-field instructor-note-field--private" htmlFor="scorecard-internal-note">
        <span><LockKeyhole size={13} />Internal – instructors and office</span><small>Not shared with the learner or parent.</small>
        <textarea id="scorecard-internal-note" value={internalNote} onChange={(event) => setInternalNote(event.target.value)} rows={3} maxLength={1000} placeholder="Add private coaching context or follow-up…" />
      </label>
    </section>

    {save.error && <p className="instructor-scorecard-submit-hint" role="alert">{save.error.message}</p>}
    <button type="submit" className="instructor-scorecard-submit" disabled={!canScore || !ratedCount || save.isPending}><Check size={17} />{saved ? 'Update scorecard' : 'Save scorecard'}</button>
    {!canScore && <p className="instructor-scorecard-submit-hint">{lesson.status === 'BOOKED' ? 'Start the lesson to score it.' : 'This lesson is closed and cannot be scored.'}</p>}
    {canScore && !ratedCount && <p className="instructor-scorecard-submit-hint">Rate at least one skill before saving.</p>}
    {save.isSuccess && <p className="instructor-scorecard-submit-hint" role="status">Scorecard saved for {name}.</p>}
  </form>
}
