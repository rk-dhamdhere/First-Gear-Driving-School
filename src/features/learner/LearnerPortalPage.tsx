import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarDays } from 'lucide-react'
import { Link } from 'react-router-dom'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { LearnerPassportCard } from '@/features/learner/LearnerPassportCard'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { api } from '@/lib/api'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { prettyDate, prettyTime, schoolTime } from '@/lib/time'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'
import type { Lesson } from '@/types/domain'
import '@/styles/learner-portal.css'

/** The learner reads this code to the instructor, which starts or ends the lesson. */
function LessonCode({ lesson }: { lesson: Lesson }) {
  const phase = lesson.status === 'BOOKED' ? 'START' : 'END'
  const code = useMutation({ mutationFn: () => api.getProofCode(lesson.lessonId, phase) })
  return (
    <div className="learner-portal-code">
      {code.data && <p role="status">Read this to your instructor: <strong>{code.data.code}</strong> <span>It works until {prettyTime(schoolTime(code.data.expires_at))}.</span></p>}
      {code.error && <p role="alert">{code.error.message}</p>}
      <button disabled={code.isPending} onClick={() => code.mutate()} type="button">{code.data ? 'New code' : phase === 'START' ? 'Show start code' : 'Show end code'}</button>
    </div>
  )
}

export default function LearnerPortalPage() {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['learner-portal-home', account?.learnerId],
    queryFn: async () => {
      const learnerId = account?.learnerId ?? ''
      const [learner, progress, cases, lessons] = await Promise.all([
        api.getLearnerRecord(learnerId), api.getProgress(learnerId), api.getRtoCases(learnerId), api.getUpcomingLessons(),
      ])
      return { learner, courseName: progress.package_name, rtoCase: cases.find((item) => item.enrollment_id === learner.enrollment?.id), lessons: lessons.filter((lesson) => lesson.learnerId === learnerId), loadedAt: Date.now() }
    },
    enabled: Boolean(account),
    // The instructor starts and ends lessons on another phone.
    refetchInterval: 30_000,
  })

  const learner = account && isLearnerAuthorized(account, account.learnerId) ? data?.learner : undefined
  const completedLessons = learner?.quota?.completed_lessons ?? 0
  const quota = learner?.quota?.total_lessons ?? 0
  const upcomingLessons = (data?.lessons ?? [])
    .filter((lesson) => lesson.status === 'IN_PROGRESS' || (lesson.status === 'BOOKED' && Date.parse(lesson.endAt) >= (data?.loadedAt ?? 0)))
    .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt))
  // Like the server: from 15 minutes before the start, and only for the learner.
  const needsCode = (lesson: Lesson) => account?.type === 'learner'
    && (lesson.status === 'IN_PROGRESS' || Date.parse(lesson.startAt) - 15 * 60_000 <= (data?.loadedAt ?? 0))
  const rtoCase = data?.rtoCase
  const daysLeft = rtoCase?.days_until_expiry ?? null
  const progress = quota ? Math.min(100, Math.round(completedLessons / quota * 100)) : 0
  const isParentView = account?.type === 'parent' && viewingProfile === 'account'

  const pageState = (isPending || isError || !data) && <PageQueryState
    className="learner-portal-page"
    error={isError || !data ? error ?? new Error('Learner account data is unavailable.') : undefined}
    errorTitle="Could not load your learner account"
    isPending={isPending}
    loadingLabel="Loading your learner account"
    onRetry={() => { void refetch() }}
  />
  if (pageState) return pageState
  if (!learner || !canAccessAction(getAccessRole(activeRole, account?.type), account?.type === 'parent' ? 'learner.authorizedProfile.view' : 'learner.ownProfile.view')) {
    return <main className="learner-portal-page"><PermissionDenied description="This account does not have an authorized learner profile." title="Permission denied" /></main>
  }

  return (
    <main className="learner-portal-page">
      <header className="learner-portal-heading">
        <p className="learner-portal-eyebrow">{isParentView ? 'PARENT / GUARDIAN ACCOUNT' : 'LEARNER ACCOUNT'}</p>
        <h1>{isParentView ? 'Learner home' : 'Home'}</h1>
        <p>{isParentView
          ? `Lessons and learner-licence dates for ${learner.name}.`
          : 'Your lesson balance, learner-licence dates, and next lesson.'}</p>
      </header>

      <section className="learner-portal-profile-card" aria-label="Linked learner profile">
        <div className="learner-portal-profile-copy">
          <span>{isParentView ? 'LINKED LEARNER' : 'LEARNER PROFILE'}</span>
          <h2>{learner.name}</h2>
          <p>{data?.courseName ?? 'No course yet'} · {learner.area}</p>
        </div>
        <span className="learner-portal-profile-status"><i />{learner.status === 'ENROLLED' ? 'Enrolled' : learner.status === 'TRIAL' ? 'Trial' : 'Getting started'}</span>
      </section>

      <section aria-label="Lessons remaining" className="learner-home-quota">
        <p>Lessons remaining</p>
        <strong>{quota ? `${learner.quota?.remaining_lessons} of ${quota} lessons left` : 'No course yet'}</strong>
        {quota > 0 && <div className="learner-home-progress-track" role="progressbar" aria-label="Lessons completed" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress}%` }} /></div>}
        <span>{completedLessons} completed</span>
      </section>

      <section aria-label="Learner licence dates" className="learner-home-licence">
        <header><h2>Learner licence</h2><span className="learner-home-licence-status"><i />{rtoCase?.ll_issue_date ? 'Issued' : 'Issue date not recorded'}</span></header>
        <dl>
          <div><dt>Issued</dt><dd>{rtoCase?.ll_issue_date ? prettyDate(rtoCase.ll_issue_date) : 'Not recorded'}</dd></div>
          <div><dt>Eligible from</dt><dd>{rtoCase?.ll_eligibility_date ? prettyDate(rtoCase.ll_eligibility_date) : 'Pending issue date'}</dd></div>
          <div><dt>Expires</dt><dd>{rtoCase?.ll_expiry_date ? prettyDate(rtoCase.ll_expiry_date) : 'Pending issue date'}</dd></div>
        </dl>
        <p>{daysLeft === null ? 'Days left: not available' : daysLeft >= 0 ? `${daysLeft} days left` : `Expired ${-daysLeft} days ago`}</p>
      </section>

      <LearnerPassportCard enrollmentId={learner.enrollment?.id ?? null} />

      <section className="learner-portal-lessons">
        <header><div><h2>Next lessons</h2></div><CalendarDays size={17} /></header>
        {upcomingLessons.length ? upcomingLessons.slice(0, 3).map((lesson) => (
          <article className="learner-portal-lesson" key={lesson.id}>
            <div><strong>{`${prettyDate(lesson.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${prettyTime(lesson.startTime)}`}</strong><span>{lesson.durationMinutes} min driving lesson</span></div>
            <LessonStatusBadge status={lesson.status} compact />
            {needsCode(lesson) && <LessonCode key={lesson.status} lesson={lesson} />}
          </article>
        )) : <p className="learner-portal-empty">No upcoming lessons are booked yet.</p>}
      </section>

      {!isParentView && (
        <Link className="learner-home-book-action" to="/learner/book">
          Book a lesson
        </Link>
      )}

      {isParentView && <p className="learner-portal-parent-phone">Parent / guardian sign-in · +91 {account.phone}</p>}
    </main>
  )
}
