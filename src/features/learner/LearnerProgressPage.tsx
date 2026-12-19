import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  CircleHelp,
  Clock3,
  GraduationCap,
  ShieldCheck,
  Star,
} from 'lucide-react'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { PhaseTwoChip } from '@/components/shared/PhaseTwoChip'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { api } from '@/lib/api'
import { calculateLessonQuotaUsage } from '@/lib/lessonStatus'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { useRoleStore } from '@/stores/roleStore'
import type { LessonStatus, MockLesson } from '@/mocks/types'
import { useLearnerBookingStore } from '@/stores/learnerBookingStore'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useLessonProgressStore } from '@/stores/lessonProgressStore'
import { useLessonStatusStore } from '@/stores/lessonStatusStore'
import '@/styles/learner-progress.css'

const emptyLessons: MockLesson[] = []
const dayMilliseconds = 86_400_000

type LicenceState = 'Waiting' | 'Eligible' | 'Expiring soon' | 'Expired'

function localDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

function shiftDate(value: string, days: number) {
  const date = parseDate(value)
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function addMonths(value: string, months: number) {
  const date = parseDate(value)
  date.setMonth(date.getMonth() + months)
  return localDate(date)
}

function daysBetween(later: string, earlier: string) {
  return Math.round((parseDate(later).getTime() - parseDate(earlier).getTime()) / dayMilliseconds)
}

function formatDate(value: string) {
  return parseDate(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatLessonDate(lesson: MockLesson) {
  return `${parseDate(lesson.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · ${lesson.startTime}`
}

function packageQuota(detail: string | undefined) {
  const count = detail?.match(/(\d+)\s+lessons?/i)?.[1]
  return count ? Number(count) : null
}

function licenceState(today: string, eligibilityDate: string, expiryDate: string, daysRemaining: number): LicenceState {
  if (today < eligibilityDate) return 'Waiting'
  if (today > expiryDate) return 'Expired'
  if (daysRemaining <= 30) return 'Expiring soon'
  return 'Eligible'
}

function completed(status: LessonStatus) {
  return status === 'COMPLETED'
}

export default function LearnerProgressPage() {
  const [todayAtMount] = useState(() => localDate(new Date()))
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const bookings = useLearnerBookingStore((state) => state.bookings)
  const lessonOverrides = useLearnerBookingStore((state) => state.lessonOverrides)
  const scorecards = useLessonProgressStore((state) => state.scorecards)
  const statusEvents = useLessonStatusStore((state) => state.events)
  const dataQuery = useQuery({
    queryKey: ['learner-progress-data', account?.learnerId],
    queryFn: async () => {
      const [learners, packages, lessons, instructors, today] = await Promise.all([
        api.getLearners(),
        api.getPackages(),
        api.getCurrentWeekLessons(),
        api.getInstructors(),
        api.getToday(),
      ])
      const learnerId = account && isLearnerAuthorized(account, account.learnerId) ? account.learnerId : ''
      const scopedLessons = lessons.filter((lesson) => lesson.learnerId === learnerId)
      const instructorIds = new Set(scopedLessons.map((lesson) => lesson.instructorId))
      return {
        learners: learners.filter((learner) => learner.id === learnerId),
        packages,
        lessons: scopedLessons,
        instructors: instructors.filter((instructor) => instructorIds.has(instructor.id)),
        today,
      }
    },
    staleTime: 30_000,
  })

  const learner = account && isLearnerAuthorized(account, account.learnerId)
    ? dataQuery.data?.learners.find((item) => item.id === account.learnerId)
    : undefined
  const allLessons = useMemo(
    () => [
      ...(dataQuery.data?.lessons ?? emptyLessons).map((lesson) => lessonOverrides[lesson.id] ?? lesson),
      ...bookings,
    ],
    [bookings, dataQuery.data?.lessons, lessonOverrides],
  )
  const lessons = useLessonsWithStatus(allLessons)
  const learnerLessons = useMemo(
    () => lessons.filter((lesson) => lesson.learnerId === learner?.id),
    [learner?.id, lessons],
  )
  const packageInfo = dataQuery.data?.packages.find((item) => item.id === learner?.packageId)
  const quota = packageQuota(packageInfo?.detail)
  const quotaUsage = learner
    ? calculateLessonQuotaUsage(learner.id, lessons, statusEvents)
    : { completedLessons: 0, policyDeductions: 0, used: 0 }
  const lessonsRemaining = quota === null ? null : Math.max(quota - quotaUsage.used, 0)
  const ringProgress = quota && lessonsRemaining !== null ? Math.round((lessonsRemaining / quota) * 100) : 0
  const today = dataQuery.data?.today ?? todayAtMount
  const issueDate = learner?.learnerLicenceDate ?? null
  const eligibilityDate = issueDate ? shiftDate(issueDate, 30) : null
  const expiryDate = issueDate ? addMonths(issueDate, 6) : null
  const daysUntilEligible = eligibilityDate ? daysBetween(eligibilityDate, today) : null
  const daysRemaining = expiryDate ? daysBetween(expiryDate, today) : null
  const llState: LicenceState = issueDate && eligibilityDate && expiryDate && daysRemaining !== null
    ? licenceState(today, eligibilityDate, expiryDate, daysRemaining)
    : 'Waiting'
  const learnerScorecards = useMemo(
    () => Object.values(scorecards).filter((scorecard) => scorecard?.learnerId === learner?.id),
    [learner?.id, scorecards],
  )
  const latestScorecard = [...learnerScorecards]
    .sort((left, right) => (right?.date ?? '').localeCompare(left?.date ?? ''))[0]
  const completedLessons = useMemo(
    () => learnerLessons
      .filter((lesson) => completed(lesson.status))
      .sort((left, right) => `${right.date} ${right.startTime}`.localeCompare(`${left.date} ${left.startTime}`)),
    [learnerLessons],
  )
  const instructorNames = new Map((dataQuery.data?.instructors ?? []).map((instructor) => [instructor.id, instructor.name]))
  const averageSkillRating = latestScorecard?.skills.length
    ? latestScorecard.skills.reduce((sum, skill) => sum + skill.rating, 0) / latestScorecard.skills.length
    : null
  const readinessInputs = [
    {
      label: 'Lesson progress',
      value: quota === null ? `${quotaUsage.completedLessons} completed · flexible package` : `${quotaUsage.completedLessons} of ${quota} completed`,
      ready: quota !== null && lessonsRemaining === 0,
    },
    {
      label: 'LL test window',
      value: issueDate && eligibilityDate && expiryDate
        ? `${llState} · eligible ${formatDate(eligibilityDate)}`
        : 'LL issue date not recorded',
      ready: llState === 'Eligible' || llState === 'Expiring soon',
    },
    {
      label: 'Skill assessment',
      value: averageSkillRating === null ? 'No shared scorecard yet' : `${averageSkillRating.toFixed(1)} / 5 average`,
      ready: averageSkillRating !== null && averageSkillRating >= 4,
    },
  ]
  const missingInputs = [
    ...(quota === null ? ['A lesson quota for this package'] : lessonsRemaining && lessonsRemaining > 0 ? [`${lessonsRemaining} included lessons still to complete`] : []),
    ...(!issueDate ? ['A learner-licence issue date'] : llState === 'Waiting' ? [`LL eligibility on ${eligibilityDate ? formatDate(eligibilityDate) : 'a future date'}`] : llState === 'Expired' ? ['A valid learner-licence window'] : []),
    ...(averageSkillRating === null ? ['A completed, shared skill assessment'] : averageSkillRating < 4 ? ['More practice on rated skills'] : []),
  ]
  const readinessScore = Math.round(readinessInputs.filter((input) => input.ready).length / readinessInputs.length * 100)
  const isParentView = account?.type === 'parent' && viewingProfile === 'account'
  const isPending = dataQuery.isPending
  const isError = dataQuery.isError || !dataQuery.data

  const pageState = (isPending || isError) && <PageQueryState
    className="learner-progress-page"
    error={isError ? dataQuery.error ?? new Error('Learning progress is unavailable.') : undefined}
    errorTitle="Could not load your progress"
    isPending={isPending}
    loadingLabel="Loading your learning progress"
    onRetry={() => { void dataQuery.refetch() }}
  />
  if (pageState) return pageState
  if (!learner || !canAccessAction(getAccessRole(activeRole, account?.type), account?.type === 'parent' ? 'learner.authorizedProfile.view' : 'learner.ownProfile.view')) {
    return <main className="learner-progress-page"><PermissionDenied description="This account does not have an authorized learner profile for progress records." title="Permission denied" /></main>
  }
  if (isParentView) {
    return (
      <main className="learner-progress-page">
        <section className="learner-progress-parent-note">
          <ShieldCheck size={19} />
          <div><h1>Switch to the learner profile to see progress</h1><p>Use the profile switcher above to view {learner.name}’s lesson notes and readiness inputs.</p></div>
        </section>
      </main>
    )
  }

  const stateLabel = issueDate
    ? llState === 'Waiting'
      ? `Eligible in ${Math.max(daysUntilEligible ?? 0, 0)} days`
      : llState === 'Expired'
        ? `Expired ${Math.abs(daysRemaining ?? 0)} days ago`
        : `${daysRemaining} days remaining`
    : 'Waiting for issue date'

  return (
    <main className="learner-progress-page">
      <header className="learner-progress-heading">
        <div>
          <p>YOUR LEARNING JOURNEY</p>
          <h1>Progress</h1>
          <span>{packageInfo?.name ?? 'Your course'} · lessons, learner licence, and feedback</span>
        </div>
        <span className="learner-progress-learner-name">{learner.name}</span>
      </header>

      <section aria-label="Lessons remaining" className="learner-progress-quota-card">
        <div
          aria-label={quota === null ? 'Flexible lesson plan' : `${lessonsRemaining} of ${quota} lessons remaining`}
          className="learner-progress-ring"
          role="img"
          style={{ '--learner-progress-angle': `${ringProgress * 3.6}deg` } as React.CSSProperties}
        >
          <div><strong>{lessonsRemaining ?? '—'}</strong><span>left</span></div>
        </div>
        <div className="learner-progress-quota-copy">
          <p>LESSONS REMAINING</p>
          <h2>{lessonsRemaining === null ? 'Flexible lesson plan' : `${lessonsRemaining} of ${quota} lessons left`}</h2>
          <span>{quotaUsage.completedLessons} completed{quotaUsage.policyDeductions ? ` · ${quotaUsage.policyDeductions} policy deduction${quotaUsage.policyDeductions === 1 ? '' : 's'}` : ''}</span>
          <div className="learner-progress-track" role="progressbar" aria-label="Lessons remaining" aria-valuenow={ringProgress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${ringProgress}%` }} /></div>
        </div>
        <BookOpenCheck className="learner-progress-quota-icon" size={20} />
      </section>

      <section aria-label="Learner licence validity countdown" className={`learner-progress-ll-card learner-progress-ll-card--${llState.toLowerCase().replace(/\s/g, '-')}`}>
        <header>
          <span className="learner-progress-ll-icon"><ShieldCheck size={18} /></span>
          <div><p>LEARNER LICENCE</p><h2>LL validity countdown</h2></div>
          <span className={`learner-progress-state-chip learner-progress-state-chip--${llState.toLowerCase().replace(/\s/g, '-')}`}>{llState}</span>
        </header>
        <strong className="learner-progress-ll-countdown">{stateLabel}</strong>
        <div className="learner-progress-ll-dates">
          <div><span>Issued</span><strong>{issueDate ? formatDate(issueDate) : 'Not recorded'}</strong></div>
          <div><span>Eligible from</span><strong>{eligibilityDate ? formatDate(eligibilityDate) : 'Pending LL issue'}</strong></div>
          <div><span>Expires</span><strong>{expiryDate ? formatDate(expiryDate) : 'Pending LL issue'}</strong></div>
        </div>
      </section>

      <section aria-label="Test readiness advisory" className="learner-progress-readiness">
        <header>
          <span className="learner-progress-readiness-icon"><GraduationCap size={18} /></span>
          <div><p>TEST READINESS</p><h2>Readiness score</h2></div>
          <PhaseTwoChip />
          <span aria-label={`${readinessScore} out of 100 advisory score`} className={`learner-progress-readiness-badge${missingInputs.length ? ' is-incomplete' : ''}`}>
            <strong>{readinessScore}</strong><small>/100</small>
          </span>
        </header>
        <div className="learner-progress-readiness-inputs">
          {readinessInputs.map((input) => (
            <div key={input.label}>
              {input.ready ? <CheckCircle2 size={15} /> : <CircleHelp size={15} />}
              <span>{input.label}</span><strong>{input.value}</strong>
            </div>
          ))}
        </div>
        <div className="learner-progress-missing">
          <strong>{missingInputs.length ? 'Still needed' : 'Missing inputs'}</strong>
          {missingInputs.length
            ? <ul>{missingInputs.map((input) => <li key={input}>{input}</li>)}</ul>
            : <p>No missing inputs in this demo profile.</p>}
        </div>
        <p className="learner-progress-advisory-note"><AlertTriangle size={14} />Advisory only. This is not an official RTO eligibility decision or a guarantee of test readiness.</p>
      </section>

      <section aria-label="Lesson progress feed" className="learner-progress-feed">
        <header>
          <div><h2>Lesson progress</h2><p>Completed lessons and notes shared with you.</p></div>
          <span>{completedLessons.length}</span>
        </header>
        {completedLessons.length ? (
          <div className="learner-progress-feed-list">
            {completedLessons.map((lesson) => {
              const scorecard = scorecards[lesson.id]
              const sharedRecord = scorecard?.learnerId === learner.id ? scorecard : undefined
              return (
                <article className="learner-progress-lesson-card" key={lesson.id}>
                  <header>
                    <div><span className="learner-progress-lesson-date"><Clock3 size={14} />{formatLessonDate(lesson)}</span><strong>{instructorNames.get(lesson.instructorId) ?? 'FirstGear instructor'}</strong></div>
                    <LessonStatusBadge status={lesson.status} compact />
                  </header>
                  <div className="learner-progress-skills">
                    <strong>Skills practiced</strong>
                    {sharedRecord?.skills.length
                      ? <ul>{sharedRecord.skills.map((skill) => <li key={skill.id}><span>{skill.label}</span><span className="learner-progress-skill-rating"><Star size={12} fill="currentColor" />{skill.rating}/5</span></li>)}</ul>
                      : <p>No skill ratings have been shared for this lesson yet.</p>}
                  </div>
                  <div className="learner-progress-public-note">
                    <strong>Public note</strong>
                    <p>{sharedRecord?.publicNote.trim() || 'No public note was shared for this lesson.'}</p>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="learner-progress-empty">
            <BookOpenCheck size={21} />
            <strong>Your progress feed will start after your first completed lesson.</strong>
            <p>Only completed lessons and feedback shared with you appear here.</p>
          </div>
        )}
        <p className="learner-progress-privacy"><ShieldCheck size={14} />Only instructor-shared skills and public notes are shown. Internal notes are private.</p>
      </section>
    </main>
  )
}
