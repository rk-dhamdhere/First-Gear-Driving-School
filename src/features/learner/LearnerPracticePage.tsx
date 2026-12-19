import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpenCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { EmptyState } from '@/components/shared/EmptyState'
import { ConflictBanner } from '@/components/shared/ConflictBanner'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { useRoleStore } from '@/stores/roleStore'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useLearnerPracticeStore, type SimulatorBooking } from '@/stores/learnerPracticeStore'
import '@/styles/learner-practice.css'

type PracticeTab = 'quiz' | 'simulator'
type QuizCategory = 'signs' | 'rules'
type AnswerVisual = 'stop' | 'no-entry' | 'speed-limit' | 'give-way' | 'parking' | 'crosswalk' | 'car' | 'signal' | 'phone' | 'roundabout' | 'road'

interface PracticeOption {
  id: string
  label: string
  visual: AnswerVisual
}

interface PracticeQuestion {
  prompt: string
  explanation: string
  answerId: string
  options: PracticeOption[]
}

interface SimulatorOption {
  id: string
  name: string
  durationMinutes: number
  availabilityStart: string
  availabilityEnd: string
}

interface SimulatorSlot {
  date: string
  startTime: string
  simulator: SimulatorOption
  sessionNumber: number
}

const simulatorPackageIds = ['car-learner', 'car-licence']
const simulatorOptions: SimulatorOption[] = [
  { id: 'simulator-01', name: 'Simulator 1', durationMinutes: 30, availabilityStart: '06:00', availabilityEnd: '20:00' },
  { id: 'simulator-02', name: 'Simulator 2', durationMinutes: 45, availabilityStart: '08:00', availabilityEnd: '20:00' },
  { id: 'simulator-03', name: 'Simulator 3', durationMinutes: 60, availabilityStart: '06:00', availabilityEnd: '18:00' },
]
const simulatorTimes = ['06:30', '08:00', '10:00', '13:00', '15:00', '17:00']

const quizSets: Record<QuizCategory, { title: string; subtitle: string; questions: PracticeQuestion[] }> = {
  signs: {
    title: 'Road signs',
    subtitle: 'Read the sign, choose the safe response.',
    questions: [
      {
        prompt: 'What should you do at this STOP sign?',
        explanation: 'Stop completely at the stop line, check for other road users, and proceed only when it is safe.',
        answerId: 'stop',
        options: [
          { id: 'stop', label: 'Stop completely, then proceed when safe', visual: 'stop' },
          { id: 'slow', label: 'Slow down but keep rolling', visual: 'speed-limit' },
          { id: 'park', label: 'Parking is allowed here', visual: 'parking' },
          { id: 'go', label: 'Continue without checking', visual: 'road' },
        ],
      },
      {
        prompt: 'What does a red circle with a white bar mean?',
        explanation: 'The No Entry sign prohibits vehicles from entering that road from this direction.',
        answerId: 'no-entry',
        options: [
          { id: 'no-entry', label: 'No entry for vehicles', visual: 'no-entry' },
          { id: 'give-way', label: 'Give way to crossing traffic', visual: 'give-way' },
          { id: 'parking', label: 'Parking area ahead', visual: 'parking' },
          { id: 'roundabout', label: 'Roundabout ahead', visual: 'roundabout' },
        ],
      },
      {
        prompt: 'What does the number inside this sign show?',
        explanation: 'A speed-limit sign gives the maximum permitted speed for that stretch. Follow a lower safe speed when conditions require it.',
        answerId: 'limit',
        options: [
          { id: 'limit', label: 'Maximum speed is 40 km/h', visual: 'speed-limit' },
          { id: 'minimum', label: 'Minimum speed is 40 km/h', visual: 'road' },
          { id: 'parking', label: 'Parking space number 40', visual: 'parking' },
          { id: 'stop', label: 'Stop for 40 seconds', visual: 'stop' },
        ],
      },
      {
        prompt: 'How should you respond to this inverted triangle sign?',
        explanation: 'Give Way means slow down and yield to traffic with priority. Stop if that is necessary to let it pass safely.',
        answerId: 'yield',
        options: [
          { id: 'yield', label: 'Give way and enter only when safe', visual: 'give-way' },
          { id: 'stop', label: 'Stop every time for 40 seconds', visual: 'stop' },
          { id: 'no-entry', label: 'Do not enter this road', visual: 'no-entry' },
          { id: 'parking', label: 'Park before the junction', visual: 'parking' },
        ],
      },
    ],
  },
  rules: {
    title: 'Traffic rules',
    subtitle: 'Practise calm, predictable choices on the road.',
    questions: [
      {
        prompt: 'A pedestrian is waiting at a marked crossing. What is the safe response?',
        explanation: 'Slow down and give pedestrians space to cross. Never pass a vehicle that has stopped at a crossing.',
        answerId: 'yield',
        options: [
          { id: 'yield', label: 'Slow down and give way to the pedestrian', visual: 'crosswalk' },
          { id: 'honk', label: 'Honk and drive through', visual: 'car' },
          { id: 'overtake', label: 'Overtake the vehicle that stopped', visual: 'road' },
          { id: 'accelerate', label: 'Accelerate before they step out', visual: 'speed-limit' },
        ],
      },
      {
        prompt: 'The signal turns amber as you approach. What should you do?',
        explanation: 'Stop before the line if you can do so safely. Do not speed up to beat the signal.',
        answerId: 'stop-safe',
        options: [
          { id: 'stop-safe', label: 'Stop before the line if it is safe', visual: 'signal' },
          { id: 'speed-up', label: 'Speed up to cross before red', visual: 'car' },
          { id: 'reverse', label: 'Reverse away from the junction', visual: 'road' },
          { id: 'phone', label: 'Use your phone while waiting', visual: 'phone' },
        ],
      },
      {
        prompt: 'You are approaching a roundabout. Who should you give way to?',
        explanation: 'Give way to traffic already circulating and enter only when you have a safe gap.',
        answerId: 'circulating',
        options: [
          { id: 'circulating', label: 'Traffic already circulating in the roundabout', visual: 'roundabout' },
          { id: 'behind', label: 'Only vehicles following behind you', visual: 'car' },
          { id: 'nobody', label: 'Nobody — enter without checking', visual: 'road' },
          { id: 'pedestrians-only', label: 'Only pedestrians, never vehicles', visual: 'crosswalk' },
        ],
      },
      {
        prompt: 'Your phone rings while you are driving. What is the safe choice?',
        explanation: 'Keep your attention on driving. Pull over in a safe, legal place and stop before using your phone.',
        answerId: 'pull-over',
        options: [
          { id: 'pull-over', label: 'Pull over safely and stop before using it', visual: 'phone' },
          { id: 'signal', label: 'Read and reply while moving slowly', visual: 'signal' },
          { id: 'answer', label: 'Answer while steering with one hand', visual: 'car' },
          { id: 'check', label: 'Check the screen at the next turn', visual: 'roundabout' },
        ],
      },
    ],
  },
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

function addDays(date: Date, count: number) {
  const result = new Date(date)
  result.setDate(result.getDate() + count)
  return result
}

function timeInMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function formatTime(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`
}

function formatDate(date: string, options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return parseDate(date).toLocaleDateString('en-IN', options)
}

function formatAttemptDate(timestamp: string) {
  return new Date(timestamp).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function durationLabel(minutes: number) {
  return `${minutes} min`
}

function AnswerIllustration({ visual }: { visual: AnswerVisual }) {
  return (
    <svg aria-hidden="true" className={`learner-practice-art learner-practice-art--${visual}`} viewBox="0 0 112 72">
      {visual === 'stop' && <><polygon points="43,7 69,7 89,23 89,49 69,65 43,65 23,49 23,23" fill="#d9423b" stroke="#fff" strokeWidth="4" /><text fill="#fff" fontSize="13" fontWeight="800" textAnchor="middle" x="56" y="41">STOP</text></>}
      {visual === 'no-entry' && <><circle cx="56" cy="36" r="29" fill="#d9423b" /><rect fill="#fff" height="9" rx="4" width="43" x="34.5" y="31.5" /></>}
      {visual === 'speed-limit' && <><circle cx="56" cy="36" r="29" fill="#fff" stroke="#d9423b" strokeWidth="7" /><text fill="#26352c" fontSize="19" fontWeight="800" textAnchor="middle" x="56" y="43">40</text></>}
      {visual === 'give-way' && <><path d="M56 64 22 12h68L56 64Z" fill="#fff" stroke="#d9423b" strokeLinejoin="round" strokeWidth="8" /><path d="M38 24h36" stroke="#d9423b" strokeWidth="4" /></>}
      {visual === 'parking' && <><rect fill="#2670a9" height="55" rx="8" width="55" x="28.5" y="8.5" /><text fill="#fff" fontSize="39" fontWeight="700" textAnchor="middle" x="56" y="51">P</text></>}
      {visual === 'crosswalk' && <><rect fill="#3275a4" height="56" rx="7" width="76" x="18" y="8" /><path d="M30 46h52M34 54h44" stroke="#fff" strokeWidth="5" /><circle cx="56" cy="22" fill="#fff" r="5" /><path d="m56 28-7 12m7-12 8 8m-8-8 1 11m-1-2-8 8m9-7 8 7" fill="none" stroke="#fff" strokeLinecap="round" strokeWidth="3" /></>}
      {visual === 'signal' && <><rect fill="#28352e" height="59" rx="9" width="34" x="39" y="6" /><circle cx="56" cy="20" fill="#d94139" r="7" /><circle cx="56" cy="36" fill="#efb936" r="7" /><circle cx="56" cy="52" fill="#51a35e" r="7" /></>}
      {visual === 'phone' && <><rect fill="#e8eef0" height="52" rx="8" stroke="#40574a" strokeWidth="3" width="32" x="40" y="10" /><rect fill="#83b5c5" height="34" rx="2" width="23" x="44.5" y="16" /><path d="m33 61 46-50" stroke="#d9423b" strokeLinecap="round" strokeWidth="7" /></>}
      {visual === 'roundabout' && <><circle cx="56" cy="36" fill="none" r="20" stroke="#347b52" strokeWidth="8" /><path d="m71 15 13 3-7 11" fill="none" stroke="#347b52" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5" /><circle cx="56" cy="36" fill="#fff" r="8" /></>}
      {visual === 'car' && <><path d="m25 46 7-16q2-5 8-5h31q6 0 9 6l7 15v11H25V46Z" fill="#498a60" /><path d="m39 29-5 14h43l-6-14H39Z" fill="#d9eef0" /><circle cx="38" cy="56" fill="#29382f" r="7" /><circle cx="74" cy="56" fill="#29382f" r="7" /></>}
      {visual === 'road' && (
        <><path d="M42 8h28l21 56H21L42 8Z" fill="#d9e3dc" /><path d="M53 12h6l-1 13h-4Zm-3 23h12l-2 13h-8Z" fill="#fff" /><circle cx="56" cy="57" fill="#4a8a5c" r="4" /></>
      )}
    </svg>
  )
}

export default function LearnerPracticePage() {
  const [todayAtMount] = useState(() => localDate(new Date()))
  const [now] = useState(() => Date.now())
  const [activeTab, setActiveTab] = useState<PracticeTab>('quiz')
  const [category, setCategory] = useState<QuizCategory | null>(null)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [quizResult, setQuizResult] = useState<{ score: number; total: number; title: string } | null>(null)
  const [selectedDate, setSelectedDate] = useState(() => localDate(addDays(new Date(), 1)))
  const [pendingSimulatorSlot, setPendingSimulatorSlot] = useState<SimulatorSlot | null>(null)
  const [feedback, setFeedback] = useState('')
  const [conflict, setConflict] = useState<{ title: string; description: string } | null>(null)
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const quizAttempts = useLearnerPracticeStore((state) => state.quizAttempts)
  const simulatorBookings = useLearnerPracticeStore((state) => state.simulatorBookings)
  const saveQuizAttempt = useLearnerPracticeStore((state) => state.saveQuizAttempt)
  const bookSimulatorSession = useLearnerPracticeStore((state) => state.bookSimulatorSession)
  const dataQuery = useQuery({
    queryKey: ['learner-practice-data', account?.learnerId],
    queryFn: async () => {
      const [learners, packages] = await Promise.all([api.getLearners(), api.getPackages()])
      const learnerId = account && isLearnerAuthorized(account, account.learnerId) ? account.learnerId : ''
      return { learners: learners.filter((learner) => learner.id === learnerId), packages }
    },
    staleTime: 30_000,
  })

  const learner = account && isLearnerAuthorized(account, account.learnerId)
    ? dataQuery.data?.learners.find((item) => item.id === account.learnerId)
    : undefined
  const packageInfo = dataQuery.data?.packages.find((item) => item.id === learner?.packageId)
  const simulatorEligible = simulatorPackageIds.includes(packageInfo?.id ?? '')
  const learnerAttempts = useMemo(
    () => quizAttempts.filter((attempt) => attempt.learnerId === learner?.id),
    [learner?.id, quizAttempts],
  )
  const learnerSimulatorBookings = useMemo(
    () => simulatorBookings
      .filter((booking) => booking.learnerId === learner?.id)
      .sort((left, right) => `${left.date} ${left.startTime}`.localeCompare(`${right.date} ${right.startTime}`)),
    [learner?.id, simulatorBookings],
  )
  const simulatorCompletedCount = simulatorEligible ? 2 : 0
  const simulatorSessionsUsed = simulatorCompletedCount + learnerSimulatorBookings.length
  const nextSessionNumber = Math.min(simulatorSessionsUsed + 1, 4)
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, index) => localDate(addDays(parseDate(todayAtMount), index + 1))),
    [todayAtMount],
  )
  const currentMinute = (() => {
    const current = new Date(now)
    return current.getHours() * 60 + current.getMinutes()
  })()

  const availableSlots = useMemo(() => {
    if (!simulatorEligible) return []
    return simulatorOptions.flatMap((simulator) => simulatorTimes.flatMap((startTime) => {
      const start = timeInMinutes(startTime)
      const opening = timeInMinutes(simulator.availabilityStart)
      const closing = timeInMinutes(simulator.availabilityEnd)
      if (start < opening || start + simulator.durationMinutes > closing) return []
      if (selectedDate === todayAtMount && start <= currentMinute) return []
      const hasConflict = learnerSimulatorBookings.some((booking) =>
        booking.date === selectedDate
        && booking.simulatorId === simulator.id
        && start < timeInMinutes(booking.startTime) + booking.durationMinutes
        && timeInMinutes(booking.startTime) < start + simulator.durationMinutes,
      )
      const resourceBooked = simulatorBookings.some((booking) =>
        booking.date === selectedDate
        && booking.simulatorId === simulator.id
        && start < timeInMinutes(booking.startTime) + booking.durationMinutes
        && timeInMinutes(booking.startTime) < start + simulator.durationMinutes,
      )
      const learnerBooked = simulatorBookings.some((booking) =>
        booking.learnerId === learner?.id
        && booking.date === selectedDate
        && start < timeInMinutes(booking.startTime) + booking.durationMinutes
        && timeInMinutes(booking.startTime) < start + simulator.durationMinutes,
      )
      if (hasConflict || resourceBooked || learnerBooked) return []
      return [{
        date: selectedDate,
        startTime,
        simulator,
        sessionNumber: nextSessionNumber,
      }]
    }))
  }, [currentMinute, learner?.id, learnerSimulatorBookings, nextSessionNumber, selectedDate, simulatorBookings, simulatorEligible, todayAtMount])

  const activeQuiz = category ? quizSets[category] : null
  const currentQuestion = activeQuiz?.questions[questionIndex]
  const isPending = dataQuery.isPending
  const isError = dataQuery.isError || !dataQuery.data
  const isParentView = account?.type === 'parent' && viewingProfile === 'account'
  const hasLearnerAccess = Boolean(learner && canAccessAction(
    getAccessRole(activeRole, account?.type),
    account?.type === 'parent' ? 'learner.authorizedProfile.view' : 'learner.ownProfile.view',
  ))

  if (!hasLearnerAccess) return <main className="learner-practice-page"><PermissionDenied description="This account does not have an authorized learner profile for practice records." title="Permission denied" /></main>

  function startQuiz(nextCategory: QuizCategory) {
    setCategory(nextCategory)
    setQuestionIndex(0)
    setSelectedAnswer(null)
    setAnswers({})
    setQuizResult(null)
    setFeedback('')
  }

  function chooseAnswer(answerId: string) {
    if (selectedAnswer !== null) return
    setSelectedAnswer(answerId)
    setAnswers((current) => ({ ...current, [questionIndex]: answerId }))
  }

  function advanceQuiz() {
    if (!activeQuiz || !currentQuestion || selectedAnswer === null || !category) return
    if (questionIndex < activeQuiz.questions.length - 1) {
      setQuestionIndex((current) => current + 1)
      setSelectedAnswer(null)
      return
    }
    const score = activeQuiz.questions.reduce((total, question, index) =>
      total + (answers[index] === question.answerId ? 1 : 0), 0)
    const result = { score, total: activeQuiz.questions.length, title: activeQuiz.title }
    setQuizResult(result)
    if (learner) {
      saveQuizAttempt({
        id: `quiz-attempt-${Date.now()}`,
        learnerId: learner.id,
        title: activeQuiz.title,
        score,
        total: activeQuiz.questions.length,
        completedAt: new Date().toISOString(),
      })
    }
  }

  function bookSelectedSimulatorSlot() {
    if (!learner || !pendingSimulatorSlot) return
    if (simulatorSessionsUsed >= 4) {
      setPendingSimulatorSlot(null)
      setFeedback('All 4 simulator sessions are already completed or booked.')
      return
    }
    const booking: SimulatorBooking = {
      id: `learner-simulator-${Date.now()}`,
      learnerId: learner.id,
      sessionNumber: pendingSimulatorSlot.sessionNumber,
      simulatorId: pendingSimulatorSlot.simulator.id,
      simulatorName: pendingSimulatorSlot.simulator.name,
      date: pendingSimulatorSlot.date,
      startTime: pendingSimulatorSlot.startTime,
      durationMinutes: pendingSimulatorSlot.simulator.durationMinutes,
      status: 'Booked',
      createdAt: new Date().toISOString(),
    }
    if (!bookSimulatorSession(booking)) {
      setPendingSimulatorSlot(null)
      setConflict({
        title: '409 · Simulator slot changed',
        description: 'That simulator slot was just booked. Refresh the schedule and choose another available time.',
      })
      setFeedback('That simulator slot was just booked. Choose another available time.')
      return
    }
    setPendingSimulatorSlot(null)
    setFeedback(`Session ${booking.sessionNumber} of 4 booked for ${formatDate(booking.date)} at ${formatTime(booking.startTime)}.`)
  }

  const pageState = (isPending || isError) && <PageQueryState
    className="learner-practice-page"
    error={isError ? dataQuery.error ?? new Error('Practice options are unavailable.') : undefined}
    errorTitle="Could not load practice options"
    isPending={isPending}
    loadingLabel="Loading your practice options"
    onRetry={() => { void dataQuery.refetch() }}
  />
  if (pageState) return pageState
  if (!learner) return <main className="learner-practice-page"><EmptyState description="No learner profile is linked to this account." title="Learner profile unavailable" /></main>
  if (isParentView) {
    return (
      <main className="learner-practice-page">
        <section className="learner-practice-parent-note"><ShieldCheck size={19} /><div><h1>Switch to the learner profile to practise</h1><p>Use the profile switcher above to open practice for {learner.name}.</p></div></section>
      </main>
    )
  }

  return (
    <main className="learner-practice-page">
      <header className="learner-practice-heading">
        <div><p>LEARN A LITTLE EVERY DAY</p><h1>Practice</h1><span>Build road confidence one question at a time.</span></div>
        <span className="learner-practice-streak"><Sparkles size={15} />Keep going</span>
      </header>
      {conflict && <ConflictBanner actionLabel="Dismiss" description={conflict.description} onAction={() => setConflict(null)} title={conflict.title} />}

      <div aria-label="Practice sections" className="learner-practice-tabs" role="tablist">
        <button aria-selected={activeTab === 'quiz'} className={activeTab === 'quiz' ? 'is-active' : ''} onClick={() => setActiveTab('quiz')} role="tab" type="button"><BookOpenCheck size={16} />Road quiz</button>
        <button aria-selected={activeTab === 'simulator'} className={activeTab === 'simulator' ? 'is-active' : ''} onClick={() => setActiveTab('simulator')} role="tab" type="button"><RotateCcw size={16} />Simulator</button>
      </div>

      {feedback && <div className="learner-practice-feedback" role="status"><CheckCircle2 size={16} /><span>{feedback}</span><button aria-label="Dismiss message" onClick={() => setFeedback('')} type="button"><X size={15} /></button></div>}

      {activeTab === 'quiz' ? (
        <section aria-label="Road safety quiz" className="learner-practice-quiz-panel" role="tabpanel">
          {!activeQuiz && (
            <>
              <div className="learner-practice-panel-intro"><span><Award size={18} /></span><div><h2>Choose your practice</h2><p>Quick visual lessons with explanations after every answer.</p></div></div>
              <div className="learner-practice-category-list">
                {(Object.keys(quizSets) as QuizCategory[]).map((quizCategory) => {
                  const quiz = quizSets[quizCategory]
                  return (
                    <button className={`learner-practice-category learner-practice-category--${quizCategory}`} key={quizCategory} onClick={() => startQuiz(quizCategory)} type="button">
                      <span className="learner-practice-category-art"><AnswerIllustration visual={quizCategory === 'signs' ? 'give-way' : 'crosswalk'} /></span>
                      <span><strong>{quiz.title}</strong><small>{quiz.questions.length} questions · about 2 minutes</small><em>{quiz.subtitle}</em></span>
                      <ChevronRight size={18} />
                    </button>
                  )
                })}
              </div>
            </>
          )}

          {activeQuiz && currentQuestion && !quizResult && (
            <div className="learner-practice-question">
              <header className="learner-practice-question-header">
                <button aria-label="Back to practice topics" onClick={() => { setCategory(null); setSelectedAnswer(null) }} type="button"><ChevronRight size={17} /></button>
                <div><strong>{activeQuiz.title}</strong><span>Question {questionIndex + 1} of {activeQuiz.questions.length}</span></div>
                <span className="learner-practice-question-count">{questionIndex + 1}/{activeQuiz.questions.length}</span>
              </header>
              <div className="learner-practice-progress-track" role="progressbar" aria-label="Quiz progress" aria-valuenow={questionIndex + 1} aria-valuemin={0} aria-valuemax={activeQuiz.questions.length}><i style={{ width: `${((questionIndex + 1) / activeQuiz.questions.length) * 100}%` }} /></div>
              <p className="learner-practice-topic-label">{category === 'signs' ? 'ROAD SIGN' : 'ROAD RULE'}</p>
              <h2>{currentQuestion.prompt}</h2>
              <div className="learner-practice-answer-grid">
                {currentQuestion.options.map((option) => {
                  const isSelected = selectedAnswer === option.id
                  const isCorrect = option.id === currentQuestion.answerId
                  const resultClass = selectedAnswer === null ? '' : isCorrect ? ' is-correct' : isSelected ? ' is-incorrect' : ''
                  return (
                    <button
                      aria-pressed={isSelected}
                      className={`learner-practice-answer${resultClass}`}
                      disabled={selectedAnswer !== null}
                      key={option.id}
                      onClick={() => chooseAnswer(option.id)}
                      type="button"
                    >
                      <span className="learner-practice-answer-art"><AnswerIllustration visual={option.visual} /></span>
                      <span className="learner-practice-answer-label">{option.label}</span>
                      {selectedAnswer !== null && isCorrect && <CheckCircle2 aria-label="Correct answer" className="learner-practice-answer-check" size={17} />}
                    </button>
                  )
                })}
              </div>
              {selectedAnswer !== null && (
                <div aria-live="polite" className={`learner-practice-answer-result${selectedAnswer === currentQuestion.answerId ? ' is-correct' : ' is-incorrect'}`}>
                  <strong>{selectedAnswer === currentQuestion.answerId ? 'Nice work!' : 'Not quite — here’s the safe choice.'}</strong>
                  <p>{currentQuestion.explanation}</p>
                </div>
              )}
              <button className="learner-practice-next" disabled={selectedAnswer === null} onClick={advanceQuiz} type="button">
                {questionIndex === activeQuiz.questions.length - 1 ? 'See my score' : 'Next question'} <ArrowRight size={16} />
              </button>
            </div>
          )}

          {quizResult && (
            <div className="learner-practice-result-screen">
              <span className="learner-practice-result-medal"><Award size={27} /></span>
              <p>QUIZ COMPLETE</p>
              <h2>{quizResult.score === quizResult.total ? 'Perfect road reading!' : 'Good practice!'}</h2>
              <strong>{quizResult.score} <small>/ {quizResult.total}</small></strong>
              <span>{quizResult.title} · your score is saved in history.</span>
              <button className="learner-practice-next" onClick={() => startQuiz(category ?? 'signs')} type="button">Try again <RotateCcw size={15} /></button>
              <button className="learner-practice-text-button" onClick={() => { setCategory(null); setQuizResult(null) }} type="button">Choose another topic</button>
            </div>
          )}

          <section aria-label="Quiz score history" className="learner-practice-history">
            <header><div><h2>Score history</h2><p>Your recent practice attempts.</p></div><span>{learnerAttempts.length}</span></header>
            {learnerAttempts.length ? (
              <ul>{learnerAttempts.slice(0, 5).map((attempt) => (
                <li key={attempt.id}><span className="learner-practice-history-icon"><Award size={15} /></span><span><strong>{attempt.title}</strong><small>{formatAttemptDate(attempt.completedAt)}</small></span><b>{attempt.score}/{attempt.total}</b></li>
              ))}</ul>
            ) : <p className="learner-practice-history-empty">Finish a quiz to start your score history.</p>}
          </section>
        </section>
      ) : (
        <section aria-label="Simulator sessions" className="learner-practice-simulator-panel" role="tabpanel">
          {simulatorEligible ? (
            <>
              <div className="learner-practice-simulator-heading">
                <div><p>SIMULATOR PRACTICE</p><h2>Sessions that build confidence</h2><span>{packageInfo?.name} includes four simulator sessions.</span></div>
                <span className="learner-practice-session-count">{Math.min(simulatorCompletedCount, 4)}/{4}</span>
              </div>
              <div className="learner-practice-session-tracker" aria-label={`${simulatorCompletedCount} of 4 sessions completed`}>
                {[1, 2, 3, 4].map((number) => {
                  const booking = learnerSimulatorBookings.find((item) => item.sessionNumber === number)
                  const status = number <= simulatorCompletedCount ? 'Completed' : booking ? 'Booked' : 'To book'
                  return (
                    <div className={`learner-practice-session-step learner-practice-session-step--${status.toLowerCase().replace(/\s/g, '-')}`} key={number}>
                      <span>{number <= simulatorCompletedCount ? <Check size={15} /> : number}</span><strong>Session {number}</strong><small>{status}</small>
                    </div>
                  )
                })}
              </div>
              <p className="learner-practice-simulator-summary">{simulatorCompletedCount} completed · {learnerSimulatorBookings.length} booked · {Math.max(4 - simulatorSessionsUsed, 0)} available to schedule</p>

              {learnerSimulatorBookings.length > 0 && (
                <div className="learner-practice-booked-list">
                  <h3>Booked sessions</h3>
                  {learnerSimulatorBookings.map((booking) => (
                    <article key={booking.id}><span><CalendarDays size={15} /></span><div><strong>Session {booking.sessionNumber} · {formatDate(booking.date)}</strong><small>{formatTime(booking.startTime)} · {booking.simulatorName} · {durationLabel(booking.durationMinutes)}</small></div><b>Booked</b></article>
                  ))}
                </div>
              )}

              {simulatorSessionsUsed < 4 ? (
                <div className="learner-practice-slot-picker">
                  <header><div><h3>Book a simulator slot</h3><p>Pick a day and an available simulator time.</p></div><Clock3 size={17} /></header>
                  <div className="learner-practice-simulator-days">
                    {days.map((date) => (
                      <button aria-pressed={selectedDate === date} className={selectedDate === date ? 'is-selected' : ''} key={date} onClick={() => setSelectedDate(date)} type="button">
                        <span>{formatDate(date, { weekday: 'short' })}</span><strong>{parseDate(date).getDate()}</strong>
                      </button>
                    ))}
                  </div>
                  <p className="learner-practice-selected-day">{formatDate(selectedDate, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                  {availableSlots.length ? (
                    <div className="learner-practice-simulator-slots">
                      {availableSlots.map((slot) => (
                        <button key={`${slot.simulator.id}-${slot.startTime}`} onClick={() => setPendingSimulatorSlot(slot)} type="button">
                          <span><Clock3 size={14} />{formatTime(slot.startTime)}</span><strong>{slot.simulator.name}</strong><small>{durationLabel(slot.simulator.durationMinutes)}</small><ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  ) : <p className="learner-practice-slot-empty">No simulator slots are available on this day. Choose another date.</p>}
                </div>
              ) : (
                <div className="learner-practice-all-booked"><CheckCircle2 size={18} /><p>All four simulator sessions are complete or booked.</p></div>
              )}
              <p className="learner-practice-demo-note"><ShieldCheck size={14} />Simulator progress and bookings are demo-only and saved for this browser session.</p>
            </>
          ) : (
            <div className="learner-practice-not-included">
              <span><AlertCircle size={20} /></span><h2>Simulator sessions aren’t included</h2>
              <p>The four-session simulator tracker is available with Car Learner and Car + Licence packages. You can still practise road signs and traffic rules in the quiz tab.</p>
            </div>
          )}
        </section>
      )}

      {pendingSimulatorSlot && (
        <div className="learner-practice-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingSimulatorSlot(null) }}>
          <section aria-label="Confirm simulator booking" aria-modal="true" className="learner-practice-sheet" role="dialog">
            <header><div><p>SIMULATOR BOOKING</p><h2>Confirm session {pendingSimulatorSlot.sessionNumber} of 4</h2></div><button aria-label="Close simulator confirmation" onClick={() => setPendingSimulatorSlot(null)} type="button"><X size={18} /></button></header>
            <div className="learner-practice-booking-summary">
              <div><CalendarDays size={16} /><span>{formatDate(pendingSimulatorSlot.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
              <div><Clock3 size={16} /><span>{formatTime(pendingSimulatorSlot.startTime)} · {durationLabel(pendingSimulatorSlot.simulator.durationMinutes)}</span></div>
              <div><RotateCcw size={16} /><span>{pendingSimulatorSlot.simulator.name}</span></div>
            </div>
            <p className="learner-practice-confirm-note">This books one of your four included simulator sessions.</p>
            <button className="learner-practice-next" onClick={bookSelectedSimulatorSlot} type="button">Confirm booking <Check size={16} /></button>
          </section>
        </div>
      )}
    </main>
  )
}
