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

import { PageQueryState } from '@/components/shared/PageQueryState'
import { api } from '@/lib/api'

import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { prettyDate, prettyDateTime, schoolDate } from '@/lib/time'
import { useRoleStore } from '@/stores/roleStore'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import type { RtoCase } from '@/types/domain'
import '@/styles/learner-progress.css'

type LicenceState = 'Waiting' | 'Eligible' | 'Expiring soon' | 'Expired'
const licenceStates: Record<NonNullable<RtoCase['licence']>, LicenceState> = {
  waiting: 'Waiting', eligible: 'Eligible', expiring_soon: 'Expiring soon', expired: 'Expired',
}
const daysBetween = (later: string, earlier: string) => Math.round((Date.parse(later) - Date.parse(earlier)) / 86_400_000)

export default function LearnerProgressPage() {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const dataQuery = useQuery({
    queryKey: ['learner-progress-data', account?.learnerId, viewingProfile],
    queryFn: async () => {
      const learnerId = account?.learnerId ?? ''
      // A parent may read the progress and shared scorecards, but not the detailed training history.
      const [learner, progress, cases, scorecards, history] = await Promise.all([
        api.getLearnerRecord(learnerId),
        api.getProgress(learnerId),
        api.getRtoCases(learnerId),
        api.getScorecards(learnerId),
        account?.type === 'parent' ? null : api.getHistory(learnerId),
      ])
      return { learner, progress, rtoCase: cases.find((item) => item.enrollment_id === learner.enrollment?.id), scorecards, history }
    },
    enabled: Boolean(account),
  })

  const learner = account && isLearnerAuthorized(account, account.learnerId) ? dataQuery.data?.learner : undefined
  const progress = dataQuery.data?.progress
  const quota = learner?.quota?.total_lessons ?? null
  const completedCount = learner?.quota?.completed_lessons ?? 0
  const deductions = learner?.quota?.quota_deductions ?? 0
  const lessonsRemaining = learner?.quota?.remaining_lessons ?? null
  const ringProgress = quota && lessonsRemaining !== null ? Math.round((lessonsRemaining / quota) * 100) : 0
  const rtoCase = dataQuery.data?.rtoCase
  const today = schoolDate()
  const issueDate = rtoCase?.ll_issue_date ?? null
  const eligibilityDate = rtoCase?.ll_eligibility_date ?? null
  const expiryDate = rtoCase?.ll_expiry_date ?? null
  const daysUntilEligible = eligibilityDate ? daysBetween(eligibilityDate, today) : null
  const daysRemaining = expiryDate ? daysBetween(expiryDate, today) : null
  const llState: LicenceState = licenceStates[rtoCase?.licence ?? 'waiting']
  const completedLessons = dataQuery.data?.history?.filter((lesson) => lesson.status === 'COMPLETED')
    ?? dataQuery.data?.scorecards.map((card) => ({ ...card, status: 'COMPLETED' as const }))
    ?? []
  const ratings = progress?.skill_performance.map((skill) => skill.latest_rating) ?? []
  const averageSkillRating = ratings.length ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length : null
  const readinessInputs = [
    {
      label: 'Lesson progress',
      value: quota === null ? `${completedCount} completed · no active course` : `${completedCount} of ${quota} completed`,
      ready: quota !== null && lessonsRemaining === 0,
    },
    {
      label: 'LL test window',
      value: issueDate && eligibilityDate && expiryDate
        ? `${llState} · eligible ${prettyDate(eligibilityDate)}`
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
    ...(quota === null ? ['An active course'] : lessonsRemaining && lessonsRemaining > 0 ? [`${lessonsRemaining} included lessons still to complete`] : []),
    ...(!issueDate ? ['A learner-licence issue date'] : llState === 'Waiting' ? [`LL eligibility on ${eligibilityDate ? prettyDate(eligibilityDate) : 'a future date'}`] : llState === 'Expired' ? ['A valid learner-licence window'] : []),
    ...(averageSkillRating === null ? ['A completed, shared skill assessment'] : averageSkillRating < 4 ? ['More practice on rated skills'] : []),
  ]
  const readyCount = readinessInputs.filter((input) => input.ready).length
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
          <span>{progress?.package_name ?? 'No course yet'} · lessons, learner licence, and feedback</span>
        </div>
        <span className="learner-progress-learner-name">{learner.name}</span>
      </header>

      <section aria-label="Lessons remaining" className="learner-progress-quota-card">
        <div
          aria-label={quota === null ? 'No active course' : `${lessonsRemaining} of ${quota} lessons remaining`}
          className="learner-progress-ring"
          role="img"
          style={{ '--learner-progress-angle': `${ringProgress * 3.6}deg` } as React.CSSProperties}
        >
          <div><strong>{lessonsRemaining ?? '—'}</strong><span>left</span></div>
        </div>
        <div className="learner-progress-quota-copy">
          <p>LESSONS REMAINING</p>
          <h2>{lessonsRemaining === null ? 'No active course' : `${lessonsRemaining} of ${quota} lessons left`}</h2>
          <span>{completedCount} completed{deductions ? ` · ${deductions} policy deduction${deductions === 1 ? '' : 's'}` : ''}</span>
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
          <div><span>Issued</span><strong>{issueDate ? prettyDate(issueDate) : 'Not recorded'}</strong></div>
          <div><span>Eligible from</span><strong>{eligibilityDate ? prettyDate(eligibilityDate) : 'Pending LL issue'}</strong></div>
          <div><span>Expires</span><strong>{expiryDate ? prettyDate(expiryDate) : 'Pending LL issue'}</strong></div>
        </div>
      </section>

      <section aria-label="Test readiness advisory" className="learner-progress-readiness">
        <header>
          <span className="learner-progress-readiness-icon"><GraduationCap size={18} /></span>
          <div><p>TEST READINESS</p><h2>Readiness checklist</h2></div>
          <span aria-label={`${readyCount} of ${readinessInputs.length} ready`} className={`learner-progress-readiness-badge${missingInputs.length ? ' is-incomplete' : ''}`}>
            <strong>{readyCount}</strong><small>/{readinessInputs.length}</small>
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
            : <p>Nothing is missing.</p>}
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
              const skills = Object.entries(lesson.skill_ratings)
              return (
                <article className="learner-progress-lesson-card" key={lesson.lesson_id}>
                  <header>
                    <div><span className="learner-progress-lesson-date"><Clock3 size={14} />{prettyDateTime(lesson.start_at)}</span></div>
                    <LessonStatusBadge status={lesson.status} compact />
                  </header>
                  <div className="learner-progress-skills">
                    <strong>Skills practiced</strong>
                    {skills.length
                      ? <ul>{skills.map(([skill, rating]) => <li key={skill}><span>{skill}</span><span className="learner-progress-skill-rating"><Star size={12} fill="currentColor" />{rating}/5</span></li>)}</ul>
                      : <p>No skill ratings have been shared for this lesson yet.</p>}
                  </div>
                  <div className="learner-progress-public-note">
                    <strong>Public note</strong>
                    <p>{lesson.public_note || 'No public note was shared for this lesson.'}</p>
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
