import CoursePackages from '@/features/public/home/CoursePackages'
import HomeDriveCTA from '@/features/public/home/HomeDriveCTA'
import HomeGallery from '@/features/public/home/HomeGallery'
import HomeSyllabus from '@/features/public/syllabus/HomeSyllabus'
import ReviewsSection from '@/features/public/reviews/ReviewsSection'
import Hero from '@/features/public/home/Hero'
import JourneyTimeline from '@/features/public/home/JourneyTimeline'
import TestReadiness from '@/features/public/home/TestReadiness'
import TrustStrip from '@/features/public/home/TrustStrip'

function HomePage() {
  return (
    <>
      <Hero />
      <TrustStrip />
      <JourneyTimeline />
      <TestReadiness />
      <CoursePackages />
      <HomeSyllabus />
      <HomeGallery />
      <HomeDriveCTA />
      <ReviewsSection />
    </>
  )
}

export default HomePage
