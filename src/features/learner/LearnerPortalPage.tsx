import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays } from 'lucide-react'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { api } from '@/lib/api'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'
import '@/styles/learner-portal.css'

function formatLessonDate(date: string, time: string) {
  return `${new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · ${time}`
}

function dateAtNoon(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

function shiftDate(value: string, days: number) {
  const date = dateAtNoon(value)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function addMonths(value: string, months: number) {
  const date = dateAtNoon(value)
  date.setMonth(date.getMonth() + months)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function daysBetween(later: string, earlier: string) {
  return Math.round((dateAtNoon(later).getTime() - dateAtNoon(earlier).getTime()) / 86_400_000)
}

function formatDisplayDate(value: string) {
  return dateAtNoon(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function lessonsInPackage(detail: string) {
  const count = detail.match(/(\d+)\s+lessons?/i)?.[1]
  return count ? Number(count) : 1
}

export default function LearnerPortalPage() {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const viewingProfile = useLearnerPortalStore((state) => state.viewingProfile)
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['learner-portal-home', account?.learnerId],
    queryFn: async () => {
      const [learners, packages, lessons, payments, today] = await Promise.all([
        api.getLearners(),
        api.getPackages(),
        api.getCurrentWeekLessons(),
        api.getPayments(),
        api.getToday(),
      ])
      const learnerId = account && isLearnerAuthorized(account, account.learnerId) ? account.learnerId : ''
      return {
        learners: learners.filter((learner) => learner.id === learnerId),
        packages,
        lessons: lessons.filter((lesson) => lesson.learnerId === learnerId),
        payments: payments.filter((payment) => payment.learnerId === learnerId),
        today,
      }
    },
  })

  const learner = account && isLearnerAuthorized(account, account.learnerId)
    ? data?.learners.find((item) => item.id === account.learnerId)
    : undefined
  const course = data?.packages.find((item) => item.id === learner?.packageId)
  const learnerLessons = useMemo(
    () => data?.lessons.filter((lesson) => lesson.learnerId === learner?.id) ?? [],
    [data?.lessons, learner?.id],
  )
  const completedLessons = learnerLessons.filter((lesson) => lesson.status === 'COMPLETED').length
  const quota = course ? lessonsInPackage(course.detail) : 0
  const upcomingLessons = learnerLessons
    .filter((lesson) => (lesson.status === 'BOOKED' || lesson.status === 'IN_PROGRESS') && lesson.date >= (data?.today ?? ''))
    .sort((left, right) => `${left.date} ${left.startTime}`.localeCompare(`${right.date} ${right.startTime}`))
  const lessonsLeft = Math.max(quota - completedLessons, 0)
  const progress = quota ? Math.min(100, Math.round(completedLessons / quota * 100)) : 0
  const issueDate = learner?.learnerLicenceDate ?? null
  const eligibilityDate = issueDate ? shiftDate(issueDate, 30) : null
  const expiryDate = issueDate ? addMonths(issueDate, 6) : null
  const daysLeft = expiryDate && data ? daysBetween(expiryDate, data.today) : null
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
          <p>{course?.name ?? 'Course details pending'} · {learner.area}, Pune</p>
        </div>
      </section>

      <section aria-label="Lessons remaining" className="learner-home-quota">
        <p>Lessons remaining</p>
        <strong>{quota ? `${lessonsLeft} of ${quota} lessons left` : 'Lesson quota not available'}</strong>
        {quota > 0 && <div className="learner-home-progress-track" role="progressbar" aria-label="Lessons completed" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress}%` }} /></div>}
        <span>{completedLessons} completed</span>
      </section>

      <section aria-label="Learner licence dates" className="learner-home-licence">
        <header><h2>Learner licence</h2><span className="learner-home-licence-status"><i />{issueDate ? 'Issued' : 'Issue date not recorded'}</span></header>
        <dl>
          <div><dt>Issued</dt><dd>{issueDate ? formatDisplayDate(issueDate) : 'Not recorded'}</dd></div>
          <div><dt>Eligible from</dt><dd>{eligibilityDate ? formatDisplayDate(eligibilityDate) : 'Pending issue date'}</dd></div>
          <div><dt>Expires</dt><dd>{expiryDate ? formatDisplayDate(expiryDate) : 'Pending issue date'}</dd></div>
        </dl>
        <p>{daysLeft === null ? 'Days left: not available' : daysLeft >= 0 ? `${daysLeft} days left` : `Expired ${Math.abs(daysLeft)} days ago`}</p>
      </section>

      <section className="learner-portal-lessons">
        <header><div><h2>Next lesson</h2></div><CalendarDays size={17} /></header>
        {upcomingLessons.length ? (
          <article className="learner-portal-lesson">
            <div><strong>{formatLessonDate(upcomingLessons[0].date, upcomingLessons[0].startTime)}</strong><span>{upcomingLessons[0].durationMinutes} min driving lesson</span></div>
          </article>
        ) : <p className="learner-portal-empty">No upcoming lesson is booked.</p>}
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
