import { lazy, Suspense } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { site } from '@/content/site'
import DesignSystemPage from '@/app/DesignSystemPage'
import SyllabusPage from '@/features/public/syllabus/SyllabusPage'
import CourseDetailPage from '@/features/public/courses/CourseDetailPage'
import CoursesPage from '@/features/public/courses/CoursesPage'
import AboutPage from '@/features/public/company/AboutPage'
import ContactPage from '@/features/public/company/ContactPage'
import FAQPage from '@/features/public/company/FAQPage'
import EnrolPage from '@/features/public/enrol/EnrolPage'
import { PublicPageStub } from '@/app/PublicPageStub'
import PublicLayout from '@/layouts/PublicLayout'
import OfficerLayout from '@/layouts/OfficerLayout'
import OwnerLayout from '@/layouts/OwnerLayout'
import InstructorLayout from '@/layouts/InstructorLayout'
import LearnerLayout from '@/layouts/LearnerLayout'
import LearnerPortalPage from '@/features/learner/LearnerPortalPage'
import LearnerOnboardingPage from '@/features/learner/LearnerOnboardingPage'
import LearnerBookPage from '@/features/learner/LearnerBookPage'
import LearnerProgressPage from '@/features/learner/LearnerProgressPage'
import LearnerPracticePage from '@/features/learner/LearnerPracticePage'
import LearnerPaymentsPage from '@/features/learner/LearnerPaymentsPage'
import DevTools from '@/components/dev/DevTools'
import { EmptyState } from '@/components/shared/EmptyState'
import { RoleRouteGuard } from '@/components/shared/RoleRouteGuard'
import { LearnerAccountGuard } from '@/components/shared/LearnerAccountGuard'
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton'
import { queryClient } from '@/lib/queryClient'
import PassportPage from '@/features/public/PassportPage'
import LoginPage from '@/features/auth/LoginPage'
import EnquiriesBoardPage from '@/features/officer/EnquiriesBoardPage'
import LearnersPage from '@/features/officer/LearnersPage'
import OfficerCalendarPage from '@/features/officer/OfficerCalendarPage'
import PaymentsPage from '@/features/officer/PaymentsPage'
import FleetPage from '@/features/officer/FleetPage'
import RtoPipelinePage from '@/features/officer/RtoPipelinePage'
import '@/styles/erp.css'
import '@/styles/enquiries-board.css'
import '@/styles/officer-learners.css'
import '@/styles/officer-rto.css'
import '@/styles/officer-payments.css'
import '@/styles/officer-fleet.css'
import '@/styles/owner-overview.css'
import '@/styles/owner-vehicles.css'
import '@/styles/owner-payroll.css'
import '@/styles/instructor-pretrip.css'
import '@/styles/instructor-scorecard.css'
import '@/styles/role-theme.css'

const OwnerOverviewPage = lazy(() => import('@/features/owner/OwnerOverviewPage'))
const OwnerLiveMapPage = lazy(() => import('@/features/owner/OwnerLiveMapPage'))
const OwnerVehiclesPage = lazy(() => import('@/features/owner/OwnerVehiclesPage'))
const OwnerPayrollPage = lazy(() => import('@/features/owner/OwnerPayrollPage'))
const OwnerAuditPage = lazy(() => import('@/features/owner/OwnerAuditPage'))
const InstructorTodayPage = lazy(() => import('@/features/instructor/InstructorTodayPage'))
const InstructorPreTripPage = lazy(() => import('@/features/instructor/InstructorPreTripPage'))
const InstructorScorecardPage = lazy(() => import('@/features/instructor/InstructorScorecardPage'))
const HomePage = lazy(() => import('@/app/HomePage'))

const pageNotFound = <EmptyState description="That workspace section is not available." title="Page not found" />

function RouteLoadingState({ label }: { label: string }) {
  return (
    <div aria-label={label} className="page-query-loading" role="status">
      <span className="sr-only">{label}</span>
      <LoadingSkeleton lines={5} />
    </div>
  )
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <DevTools />
        <Routes>
          <Route element={<PassportPage />} path="/passport/:token" />
          <Route element={<LoginPage />} path="/login" />
          <Route element={<PublicLayout />}>
            <Route
              path="/"
              element={<Suspense fallback={<RouteLoadingState label="Loading home page" />}><HomePage /></Suspense>}
            />
            <Route path="/courses" element={<CoursesPage />} />
            <Route path="/courses/:slug" element={<CourseDetailPage />} />
            <Route path="/syllabus" element={<SyllabusPage />} />
            <Route path="/syllabus/:slug" element={<SyllabusPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/faq" element={<FAQPage />} />
            <Route path="/upload-documents" element={<Navigate replace to="/learner/onboarding" />} />
            <Route
              path="/enrol"
              element={<EnrolPage />}
            />
            <Route
              path="/privacy"
              element={<PublicPageStub description={site.pages.legal.privacy.description} title={site.pages.legal.privacy.title} />}
            />
            <Route
              path="/terms"
              element={<PublicPageStub description={site.pages.legal.terms.description} title={site.pages.legal.terms.title} />}
            />
            <Route
              path="/cancellation"
              element={<PublicPageStub description={site.pages.legal.cancellation.description} title={site.pages.legal.cancellation.title} />}
            />
            <Route
              path="*"
              element={<PublicPageStub description={site.pages.legal.notFound.description} title={site.pages.legal.notFound.title} />}
            />
          </Route>
          <Route element={<RoleRouteGuard role="officer"><OfficerLayout /></RoleRouteGuard>} path="/officer">
            <Route element={<EnquiriesBoardPage />} index />
            <Route element={<EnquiriesBoardPage />} path="enquiries" />
            <Route element={<LearnersPage />} path="learners" />
            <Route element={<OfficerCalendarPage />} path="calendar" />
            <Route element={<RtoPipelinePage />} path="rto" />
            <Route element={<RtoPipelinePage />} path="rto-pipeline" />
            <Route element={<PaymentsPage />} path="payments" />
            <Route element={<FleetPage />} path="fleet" />
            <Route element={pageNotFound} path=":page" />
          </Route>
          <Route element={<RoleRouteGuard role="owner"><OwnerLayout /></RoleRouteGuard>} path="/owner">
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading owner analytics" />}><OwnerOverviewPage /></Suspense>} index />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading owner analytics" />}><OwnerOverviewPage /></Suspense>} path="overview" />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading simulated fleet locations" />}><OwnerLiveMapPage /></Suspense>} path="live-map" />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading vehicle health data" />}><OwnerVehiclesPage /></Suspense>} path="vehicles" />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading payroll" />}><OwnerPayrollPage /></Suspense>} path="payroll" />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading audit trail" />}><OwnerAuditPage /></Suspense>} path="audit" />
            <Route element={pageNotFound} path=":page" />
          </Route>
          <Route element={<RoleRouteGuard role="instructor"><InstructorLayout /></RoleRouteGuard>} path="/instructor">
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading your day" />}><InstructorTodayPage /></Suspense>} index />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading your day" />}><InstructorTodayPage /></Suspense>} path="today" />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading pre-trip check" />}><InstructorPreTripPage /></Suspense>} path="pre-trip" />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading lesson scorecard" />}><InstructorScorecardPage /></Suspense>} path="scorecard" />
            <Route element={<Suspense fallback={<RouteLoadingState label="Loading lesson scorecard" />}><InstructorScorecardPage /></Suspense>} path="scorecard/:lessonId" />
            <Route element={pageNotFound} path=":page" />
          </Route>
          <Route element={<RoleRouteGuard role="learner"><LearnerAccountGuard><LearnerLayout /></LearnerAccountGuard></RoleRouteGuard>} path="/learner">
            <Route element={<LearnerPortalPage />} index />
            <Route element={<LearnerBookPage />} path="book" />
            <Route element={<LearnerProgressPage />} path="progress" />
            <Route element={<LearnerPracticePage />} path="practice" />
            <Route element={<LearnerPaymentsPage />} path="payments" />
            <Route element={<LearnerOnboardingPage />} path="onboarding" />
            <Route element={pageNotFound} path=":page" />
          </Route>
          <Route path="/design-system" element={<DesignSystemPage />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
