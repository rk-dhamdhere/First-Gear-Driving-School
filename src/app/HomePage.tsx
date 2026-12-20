import { lazy, useEffect } from 'react'
import Hero from '@/features/public/home/Hero'
import LazyHomeSection from '@/features/public/home/LazyHomeSection'
import { startHomeMotion } from '@/lib/motion'

const JourneyTimeline = lazy(() => import('@/features/public/home/JourneyTimeline'))
const TestReadiness = lazy(() => import('@/features/public/home/TestReadiness'))
const CoursePackages = lazy(() => import('@/features/public/home/CoursePackages'))
const HomeSyllabus = lazy(() => import('@/features/public/syllabus/HomeSyllabus'))
const HomeDriveCTA = lazy(() => import('@/features/public/home/HomeDriveCTA'))

function HomePage() {
  useEffect(() => startHomeMotion(), [])

  return (
    <>
      <Hero />
      <LazyHomeSection className="home-lazy-section--journey"><JourneyTimeline /></LazyHomeSection>
      <LazyHomeSection className="home-lazy-section--readiness"><TestReadiness /></LazyHomeSection>
      <LazyHomeSection className="home-lazy-section--courses"><CoursePackages /></LazyHomeSection>
      <LazyHomeSection className="home-lazy-section--syllabus"><HomeSyllabus /></LazyHomeSection>
      <LazyHomeSection className="home-lazy-section--cta"><HomeDriveCTA /></LazyHomeSection>
    </>
  )
}

export default HomePage
