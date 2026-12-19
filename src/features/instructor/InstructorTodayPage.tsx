import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  MapPin,
  Navigation,
  NotebookPen,
  Shield,
  UserRound,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'
import { Can } from '@/components/shared/Can'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import { demoInstructorId } from '@/lib/permissions'
import type { MockInstructor, MockLearner, MockLesson, MockPackage, MockVehicle } from '@/mocks/types'
import '@/styles/instructor-today.css'

type RouteLesson = MockLesson & {
  learner: MockLearner
  vehicle: MockVehicle
  address: string
}

const emptyInstructors: MockInstructor[] = []
const emptyLearners: MockLearner[] = []
const emptyPackages: MockPackage[] = []
const emptyVehicles: MockVehicle[] = []

const areaLandmarks: Record<string, string> = {
  Aundh: 'ITI Road',
  Baner: 'Baner Road',
  Hadapsar: 'Magarpatta Road',
  'Karve Nagar': 'Karve Road',
  'Koregaon Park': 'North Main Road',
  Kharadi: 'EON Free Zone Road',
  Kothrud: 'Paud Road',
  'Pimple Saudagar': 'Kunal Icon Road',
  VimanNagar: 'Symbiosis Road',
  'Viman Nagar': 'Symbiosis Road',
  Wakad: 'Datta Mandir Road',
}

const publicNotes = [
  'Good progress with low-speed control and smooth starts. Next session will practise turns and lane positioning.',
  'Completed vehicle familiarisation and basic controls. Keep practising mirror checks before each turn.',
  'Steady improvement with clutch coordination. Next focus: hill starts and calm decision-making at junctions.',
]

const privateNotes = [
  'Prefers short, clear instructions. Build confidence before increasing traffic complexity.',
  'Arrives early; practise reverse parking again before the next assessment.',
  'Check in about seat and mirror setup before starting the lesson.',
]

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dateFromString(value: string) {
  return new Date(`${value}T12:00:00`)
}

function weekDates(today: string) {
  const selected = dateFromString(today)
  const monday = new Date(selected)
  monday.setDate(selected.getDate() - ((selected.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday)
    date.setDate(monday.getDate() + index)
    return localDate(date)
  })
}

function formatClock(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  const date = new Date()
  date.setHours(hours, minutes, 0, 0)
  return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(date)
}

function getAddress(learner: MockLearner) {
  const landmark = areaLandmarks[learner.area] ?? 'Main Road'
  return `Near ${landmark}, ${learner.area}, Pune`
}

function buildRouteLessons(
  date: string,
  instructorId: string,
  lessons: MockLesson[],
  learners: MockLearner[],
  packages: MockPackage[],
  vehicles: MockVehicle[],
): RouteLesson[] {
  const learnersById = new Map(learners.map((learner) => [learner.id, learner]))
  const vehiclesById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]))
  return lessons
    .filter((lesson) => lesson.date === date && lesson.instructorId === instructorId)
    .flatMap((lesson) => {
      const learner = learnersById.get(lesson.learnerId)
      const vehicle = vehiclesById.get(lesson.vehicleId)
      if (!learner || !vehicle) return []
      const course = packages.find((item) => item.id === learner.packageId)
      return [{
        ...lesson,
        durationMinutes: lesson.durationMinutes || (course?.vehicle === 'bike' ? 30 : 45),
        learner,
        vehicle,
        address: getAddress(learner),
      }]
    })
    .sort((left, right) => left.startTime.localeCompare(right.startTime))
}

function lessonQuota(course?: MockPackage) {
  const count = course?.detail.match(/(\d+)\s+lessons?/i)?.[1]
  return count ? Number(count) : 20
}

function fullDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(dateFromString(date))
}

function dateParts(date: string) {
  const value = dateFromString(date)
  return {
    weekday: new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(value),
    day: new Intl.DateTimeFormat('en-IN', { day: 'numeric' }).format(value),
  }
}

function getMapUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

export default function InstructorTodayPage() {
  const todayQuery = useQuery({ queryKey: ['instructor-today-date'], queryFn: api.getToday, staleTime: 30_000 })
  const lessonQuery = useQuery({
    queryKey: ['instructor-today-lessons', demoInstructorId],
    queryFn: async () => (await api.getCurrentWeekLessons()).filter((lesson) => lesson.instructorId === demoInstructorId),
    staleTime: 30_000,
  })
  const learnersQuery = useQuery({
    queryKey: ['instructor-today-learners', demoInstructorId],
    queryFn: async () => {
      const lessons = (await api.getCurrentWeekLessons()).filter((lesson) => lesson.instructorId === demoInstructorId)
      const learnerIds = new Set(lessons.map((lesson) => lesson.learnerId))
      return (await api.getLearners()).filter((learner) => learnerIds.has(learner.id))
    },
    staleTime: 30_000,
  })
  const instructorsQuery = useQuery({
    queryKey: ['instructor-today-instructors', demoInstructorId],
    queryFn: async () => (await api.getInstructors()).filter((item) => item.id === demoInstructorId),
    staleTime: 30_000,
  })
  const vehiclesQuery = useQuery({
    queryKey: ['instructor-today-vehicles', demoInstructorId],
    queryFn: async () => {
      const lessons = (await api.getCurrentWeekLessons()).filter((lesson) => lesson.instructorId === demoInstructorId)
      const vehicleIds = new Set(lessons.map((lesson) => lesson.vehicleId))
      return (await api.getVehicles()).filter((vehicle) => vehicleIds.has(vehicle.id))
    },
    staleTime: 30_000,
  })
  const packagesQuery = useQuery({ queryKey: ['instructor-today-packages'], queryFn: api.getPackages, staleTime: 30_000 })
  const lessonsWithStatus = useLessonsWithStatus(lessonQuery.data)
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedLesson, setSelectedLesson] = useState<RouteLesson | null>(null)
  const [privateNoteDrafts, setPrivateNoteDrafts] = useState<Record<string, string>>({})
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null)

  const today = todayQuery.data ?? localDate()
  const instructors = instructorsQuery.data ?? emptyInstructors
  const learners = learnersQuery.data ?? emptyLearners
  const lessons = lessonsWithStatus
  const packages = packagesQuery.data ?? emptyPackages
  const vehicles = vehiclesQuery.data ?? emptyVehicles
  const instructor = instructors[0]
  const dates = useMemo(() => weekDates(today), [today])
  const activeDate = selectedDate || today
  const routeLessons = useMemo(
    () => instructor ? buildRouteLessons(activeDate, instructor.id, lessons, learners, packages, vehicles) : [],
    [activeDate, instructor, learners, lessons, packages, vehicles],
  )
  const nextLesson = routeLessons.find((lesson) => lesson.status === 'BOOKED' || lesson.status === 'IN_PROGRESS')
  const completedCount = routeLessons.filter((lesson) => lesson.status === 'COMPLETED').length
  const hasError = todayQuery.isError || lessonQuery.isError || learnersQuery.isError || instructorsQuery.isError || vehiclesQuery.isError || packagesQuery.isError
  const error = todayQuery.error ?? lessonQuery.error ?? learnersQuery.error ?? instructorsQuery.error ?? vehiclesQuery.error ?? packagesQuery.error
  const isPending = todayQuery.isPending || lessonQuery.isPending || learnersQuery.isPending || instructorsQuery.isPending || vehiclesQuery.isPending || packagesQuery.isPending

  useEffect(() => {
    if (!selectedLesson) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedLesson(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedLesson])

  const missingData = !todayQuery.data || !lessonQuery.data || !learnersQuery.data || !instructorsQuery.data || !vehiclesQuery.data || !packagesQuery.data
  const pageState = (isPending || hasError || missingData) && <PageQueryState
    className="instructor-today-page"
    error={hasError || missingData ? error ?? new Error('Today’s schedule is unavailable.') : undefined}
    errorTitle="Could not load today’s schedule"
    isPending={isPending}
    loadingLabel="Loading your day"
    onRetry={() => { void Promise.all([todayQuery.refetch(), lessonQuery.refetch(), learnersQuery.refetch(), instructorsQuery.refetch(), vehiclesQuery.refetch(), packagesQuery.refetch()]) }}
  />
  if (pageState) return pageState
  if (!instructor) return <main className="instructor-today-page"><EmptyState description="No instructor profile is available for this demo." title="No instructor found" /></main>

  const weekLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(dateFromString(today))

  return (
    <main className="instructor-today-page">
      <header className="instructor-today-header">
        <div><p className="instructor-today-eyebrow">YOUR SHIFT</p><h1>Good to see you, {instructor.name.split(' ')[0]}</h1><p>{fullDate(activeDate)}</p></div>
        <span className="instructor-shift-pill"><i />On shift</span>
      </header>

      <section className="instructor-shift-card" aria-label="Shift details">
        <div className="instructor-shift-main"><span className="instructor-shift-icon"><Clock3 size={17} /></span><div><strong>8:00 AM – 5:00 PM</strong><small>Day shift · {instructor.area} zone</small></div></div>
        <div className="instructor-shift-stats"><span><strong>{routeLessons.length}</strong> lessons</span><i /><span><strong>{completedCount}</strong> completed</span></div>
      </section>

      <section className="instructor-date-section" aria-label="Choose a day">
        <header><div><h2>This week</h2><p>{weekLabel}</p></div><CalendarDays size={17} /></header>
        <div className="instructor-date-strip">{dates.map((date) => {
          const parts = dateParts(date)
          const isToday = date === today
          const isSelected = date === activeDate
          const count = lessons.filter((lesson) => lesson.date === date && lesson.instructorId === instructor.id).length
          return <button type="button" className={`instructor-date-button${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`} key={date} aria-pressed={isSelected} onClick={() => { setSelectedDate(date); setSavedNoteId(null) }}>
            <span>{isToday ? 'Today' : parts.weekday}</span><strong>{parts.day}</strong><i aria-label={`${count} scheduled lessons`}>{count || ''}</i>
          </button>
        })}</div>
      </section>

      {nextLesson && <button type="button" className="instructor-next-card" onClick={() => setSelectedLesson(nextLesson)}>
        <span className="instructor-next-flag"><Navigation size={13} />NEXT LESSON</span>
        <div className="instructor-next-details"><span className="instructor-next-time">{formatClock(nextLesson.startTime)}</span><div><strong>{nextLesson.learner.name}</strong><span>{nextLesson.vehicle.model} · {nextLesson.durationMinutes} min</span><LessonStatusBadge status={nextLesson.status} compact /></div><ChevronRight size={18} /></div>
        <div className="instructor-next-address"><MapPin size={14} /><span>{nextLesson.address}</span></div>
      </button>}

      <section className="instructor-timeline-section">
        <header className="instructor-section-heading"><div><p className="instructor-today-eyebrow">YOUR ROUTE</p><h2>Today’s lessons</h2></div><span>{routeLessons.length} stops</span></header>
        {routeLessons.length ? <div className="instructor-timeline">{routeLessons.map((lesson) => {
          const isNext = lesson.id === nextLesson?.id
          return <article className={`instructor-lesson${isNext ? ' is-next' : ''}${lesson.status === 'COMPLETED' ? ' is-completed' : ''}`} key={lesson.id}>
            <div className="instructor-lesson-time"><strong>{formatClock(lesson.startTime)}</strong><small>{lesson.durationMinutes} min</small></div>
            <span className="instructor-timeline-marker" aria-hidden="true">{lesson.status === 'COMPLETED' ? <Check size={12} /> : null}</span>
            <div className="instructor-lesson-card">
              <button type="button" className="instructor-learner-button" onClick={() => { setSelectedLesson(lesson); setSavedNoteId(null) }}>
                <span className="instructor-learner-avatar">{lesson.learner.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
                <span><strong>{lesson.learner.name}</strong><small>{lesson.status === 'COMPLETED' ? 'Lesson completed' : lesson.status === 'IN_PROGRESS' ? 'Lesson in progress' : lesson.status === 'CANCELLED' ? 'Lesson cancelled' : lesson.status === 'NO_SHOW' ? 'Learner did not attend' : isNext ? 'Next lesson' : 'Upcoming lesson'}</small><LessonStatusBadge status={lesson.status} compact /></span>
                <ChevronRight size={17} />
              </button>
              <div className="instructor-lesson-vehicle"><span className="instructor-vehicle-symbol">CAR</span><div><strong>{lesson.vehicle.model}</strong><small>{lesson.vehicle.registration}</small></div></div>
              <div className="instructor-pickup-row"><MapPin size={15} /><span>{lesson.address}</span><a href={getMapUrl(lesson.address)} target="_blank" rel="noreferrer" aria-label={`Open map for ${lesson.learner.name} pickup`}><ArrowUpRight size={15} /><span>Map</span></a></div>
            </div>
          </article>
        })}</div> : <div className="instructor-empty-route"><CalendarDays size={21} /><strong>No lessons scheduled</strong><span>Enjoy the open time in your shift.</span></div>}
      </section>

      <footer className="instructor-today-footer"><span>FirstGear Instructor</span><span>Schedule syncs with the Pune team</span></footer>

      {selectedLesson && <LearnerQuickProfile
        lesson={selectedLesson}
        lessons={lessons}
        packages={packages}
        privateNote={privateNoteDrafts[selectedLesson.learner.id] ?? privateNotes[(learners.findIndex((item) => item.id === selectedLesson.learner.id) + 3) % privateNotes.length]}
        saved={savedNoteId === selectedLesson.learner.id}
        onClose={() => setSelectedLesson(null)}
        onNoteChange={(value) => {
          setPrivateNoteDrafts((current) => ({ ...current, [selectedLesson.learner.id]: value }))
          setSavedNoteId(null)
        }}
        onSaveNote={() => setSavedNoteId(selectedLesson.learner.id)}
      />}
    </main>
  )
}

function LearnerQuickProfile({
  lesson,
  lessons,
  packages,
  privateNote,
  saved,
  onClose,
  onNoteChange,
  onSaveNote,
}: {
  lesson: RouteLesson
  lessons: MockLesson[]
  packages: MockPackage[]
  privateNote: string
  saved: boolean
  onClose: () => void
  onNoteChange: (value: string) => void
  onSaveNote: () => void
}) {
  const course = packages.find((item) => item.id === lesson.learner.packageId)
  const completedLessons = lessons.filter((item) => item.learnerId === lesson.learner.id && item.status === 'COMPLETED').length
  const quota = lessonQuota(course)
  const progress = Math.min(100, Math.round(completedLessons / quota * 100))
  const learnerIndex = Number(lesson.learner.id.replace(/\D/g, '')) - 1
  const publicNote = publicNotes[learnerIndex % publicNotes.length]

  return <div className="instructor-sheet-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="instructor-quick-sheet" role="dialog" aria-modal="true" aria-labelledby="instructor-profile-name">
      <div className="instructor-sheet-grab" />
      <header className="instructor-sheet-header"><div><p className="instructor-today-eyebrow">LEARNER QUICK PROFILE</p><h2 id="instructor-profile-name">{lesson.learner.name}</h2><span><MapPin size={13} />{lesson.learner.area} · {course?.name ?? 'Driving course'}</span></div><button type="button" aria-label="Close learner profile" onClick={onClose}><X size={18} /></button></header>
      <div className="instructor-profile-scroll">
        <section className="instructor-profile-progress" aria-label="Learner progress summary">
          <div className="instructor-profile-progress-heading"><span><UserRound size={15} />COURSE PROGRESS</span><strong>{completedLessons} / {quota} lessons</strong></div>
          <div className="instructor-progress-track" role="progressbar" aria-label="Lesson progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress}%` }} /></div>
          <div className="instructor-progress-meta"><span>{course?.name ?? 'Current course'}</span><span>{lesson.learner.status === 'ENROLLED' ? 'Enrolled' : 'Trial learner'}</span></div>
        </section>

        <section className="instructor-profile-section">
          <header><div className="instructor-profile-section-icon"><NotebookPen size={15} /></div><div><h3>Last public note</h3><span>Shared with learner · 2 days ago</span></div></header>
          <p className="instructor-public-note">{publicNote}</p>
        </section>

        <Can action="note.internal.write">
        <section className="instructor-profile-section instructor-private-section">
          <header><div className="instructor-profile-section-icon"><Shield size={15} /></div><div><h3>Instructor notes <span className="instructor-private-label">PRIVATE</span></h3><span>Visible only to the instructor team</span></div></header>
          <label className="instructor-private-note-label" htmlFor="instructor-private-note">Internal note</label>
          <textarea id="instructor-private-note" value={privateNote} onChange={(event) => onNoteChange(event.target.value)} rows={3} maxLength={500} placeholder="Add a private teaching note…" />
          <div className="instructor-private-actions"><span>{saved ? <><Check size={12} />Saved on this device</> : 'Not shared with learner'}</span><button type="button" onClick={onSaveNote} disabled={saved || !privateNote.trim()}>{saved ? 'Saved' : 'Save private note'}</button></div>
        </section>
        </Can>

        <section className="instructor-profile-session"><Clock3 size={14} /><span>Today · {formatClock(lesson.startTime)} · {lesson.durationMinutes} min session</span></section>
      </div>
    </section>
  </div>
}
