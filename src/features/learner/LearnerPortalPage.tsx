import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, CalendarDays, CreditCard, GraduationCap, ShieldCheck } from 'lucide-react'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { LearnerPassportCard } from '@/features/learner/LearnerPassportCard'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { api } from '@/lib/api'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'
import '@/styles/learner-portal.css'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

function formatLessonDate(date: string, time: string) {
  return `${new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · ${time}`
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
  const outstanding = data?.payments
    .filter((payment) => payment.learnerId === learner?.id && payment.status !== 'PAID')
    .reduce((sum, payment) => sum + payment.amount, 0) ?? 0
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
        <p className="learner-portal-eyebrow">{isParentView ? 'PARENT / GUARDIAN ACCOUNT' : 'YOUR LEARNER ACCOUNT'}</p>
        <h1>{isParentView ? 'Family overview' : `Welcome, ${learner.name.split(' ')[0]}`}</h1>
        <p>{isParentView
          ? 'A quick view of your linked learner’s lessons and course account.'
          : 'Your lessons, course progress, and account details in one place.'}</p>
      </header>

      <section className="learner-portal-profile-card" aria-label="Linked learner profile">
        <span className="learner-portal-avatar">{learner.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
        <div className="learner-portal-profile-copy">
          <span>{isParentView ? 'LINKED LEARNER' : 'LEARNER PROFILE'}</span>
          <h2>{learner.name}</h2>
          <p>{course?.name ?? 'Course details pending'} · {learner.area}, Pune</p>
        </div>
        <span className="learner-portal-profile-status"><i />{learner.status === 'ENROLLED' ? 'Enrolled' : learner.status === 'TRIAL' ? 'Trial' : 'Getting started'}</span>
      </section>

      <section aria-label="Learner account summary" className="learner-portal-metrics">
        <article><span><CalendarDays size={16} /></span><small>Upcoming lessons</small><strong>{upcomingLessons.length}</strong></article>
        <article><span><GraduationCap size={16} /></span><small>Lessons completed</small><strong>{completedLessons}{quota ? ` / ${quota}` : ''}</strong></article>
        <article><span><CreditCard size={16} /></span><small>Outstanding dues</small><strong>{outstanding ? currency.format(outstanding) : 'All clear'}</strong></article>
      </section>

      <LearnerPassportCard learnerId={learner.id} parentView={isParentView} />

      {!isParentView && (
        <section className="learner-portal-progress" aria-label="Course progress">
          <header><span><BookOpen size={16} /> Course progress</span><strong>{progress}%</strong></header>
          <div className="learner-portal-progress-track" role="progressbar" aria-label="Completed lessons" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress}%` }} /></div>
          <p>{completedLessons} completed of {quota} included lessons</p>
        </section>
      )}

      <section className="learner-portal-lessons">
        <header><div><h2>{isParentView ? 'Learner’s next lessons' : 'Your next lessons'}</h2><p>Booked sessions from this week’s schedule.</p></div><CalendarDays size={17} /></header>
        {upcomingLessons.length ? upcomingLessons.slice(0, 3).map((lesson) => (
          <article className="learner-portal-lesson" key={lesson.id}>
            <div><strong>{formatLessonDate(lesson.date, lesson.startTime)}</strong><span>{lesson.durationMinutes} min driving lesson</span></div>
            <LessonStatusBadge status={lesson.status} compact />
          </article>
        )) : <p className="learner-portal-empty">No upcoming lessons are booked yet.</p>}
      </section>

      <aside className="learner-portal-privacy">
        <ShieldCheck size={17} />
        <p>{isParentView
          ? `This account is linked to ${learner.name}. Switch profiles in the top bar to see the learner’s own view.`
          : 'Your personal learner information is shown only in your learner profile and to authorized FirstGear staff.'}</p>
      </aside>

      {isParentView && <p className="learner-portal-parent-phone">Parent / guardian sign-in · +91 {account.phone}</p>}
    </main>
  )
}
