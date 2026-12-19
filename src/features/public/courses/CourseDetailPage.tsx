import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { coursePackages, type CoursePackage } from '@/config/coursePackages'
import { publicSite } from '@/config/publicSite'
import { Accordion, Ribbon } from '@/components/design-system/components'

const allCourses = [...coursePackages.fresher, ...coursePackages.refresher]

function CourseDetailPage() {
  const { slug } = useParams()
  const course = allCourses.find((item) => item.slug === slug)

  if (!course) {
    return (
      <section aria-labelledby="course-not-found-title" className="public-container public-course-not-found">
        <p className="public-eyebrow">COURSES · FIRSTGEAR</p>
        <h1 id="course-not-found-title">We couldn’t find that course.</h1>
        <p>Browse the available courses and find a good place to start.</p>
        <Link className="fg-button fg-button-primary" to="/courses">
          View all courses <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </section>
    )
  }

  return <CourseDetails course={course} />
}

function CourseDetails({ course }: { course: CoursePackage }) {
  return (
    <section aria-labelledby="course-detail-title" className="public-course-detail">
      <div className="public-container">
        <Link className="public-course-back" to="/courses">
          <ArrowLeft aria-hidden="true" className="size-4" /> All courses
        </Link>
        <header className="public-course-detail-header">
          <p className="public-eyebrow">{course.code} · {course.category === 'beginner' ? 'BEGINNER COURSE' : 'REFRESHER COURSE'}</p>
          <h1 id="course-detail-title">{course.name}</h1>
          <p>{course.description}</p>
        </header>

        <div className="public-course-detail-layout">
          <div className="public-course-detail-content">
            <section aria-labelledby="course-inclusions-title" className="public-course-detail-section">
              <p className="public-eyebrow">WHAT’S INCLUDED</p>
              <h2 id="course-inclusions-title">A clear plan for your next drive.</h2>
              <ul className="public-course-inclusions">
                {course.inclusions.map((inclusion) => (
                  <li key={inclusion}>
                    <span><Check aria-hidden="true" className="size-4" /></span>
                    {inclusion}
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="course-lessons-title" className="public-course-detail-section">
              <p className="public-eyebrow">LESSONS · PRACTICE</p>
              <h2 id="course-lessons-title">Know what to expect.</h2>
              <div className="public-course-lesson-facts">
                <article>
                  <span>LESSON COUNT</span>
                  <strong>{course.lessonCount ?? 'Plan with instructor'}</strong>
                </article>
                <article>
                  <span>LESSON DURATION</span>
                  <strong>
                    {course.lessonDurationMinutes
                      ? `${course.lessonDurationMinutes} minutes each`
                      : course.durationLabel}
                  </strong>
                </article>
              </div>
              {!course.lessonCount && (
                <p className="public-course-neutral-note">
                  Exact lesson count and timing can be confirmed with your instructor before enrolment.
                </p>
              )}
              <div className="public-course-simulator">
                <p className="public-eyebrow">SIMULATOR SESSIONS</p>
                <p>{course.simulatorDetails}</p>
              </div>
            </section>

            <section aria-labelledby="course-faq-title" className="public-course-detail-section">
              <p className="public-eyebrow">GOOD TO KNOW</p>
              <h2 id="course-faq-title">A few common questions.</h2>
              <div className="public-course-faq">
                {course.faqs.map((item, index) => (
                  <Accordion
                    answer={item.answer}
                    key={item.question}
                    open={index === 0}
                    question={item.question}
                  />
                ))}
                <Accordion
                  answer={course.simulatorDetails}
                  question="Are simulator sessions part of this package?"
                />
              </div>
            </section>
          </div>

          <aside aria-label={`${course.name} enrolment information`} className="public-course-enrol-card">
            {publicSite.offer.enabled && <Ribbon>{publicSite.offer.freeSessionLabel}</Ribbon>}
            <p className="public-eyebrow">COURSE PRICE</p>
            <strong className="public-course-enrol-price">{course.price}</strong>
            <p className="public-course-enrol-duration">{course.durationLabel}</p>
            <Link className="fg-button fg-button-primary" to="/enrol">
              Enrol now <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <p className="public-course-enrol-help">
              Need help choosing? <Link to="/contact">Talk to our team</Link>
            </p>
          </aside>
        </div>
      </div>
    </section>
  )
}

export default CourseDetailPage
