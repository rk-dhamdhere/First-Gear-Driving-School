import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { coursePackages, type CoursePackage } from '@/config/coursePackages'
import { site } from '@/content/site'
import '@/styles/public-inner.css'

const allCourses = [...coursePackages.fresher, ...coursePackages.refresher]

function CourseDetailPage() {
  const { slug } = useParams()
  const course = allCourses.find((item) => item.slug === slug)

  if (!course) {
    return (
      <div className="inner-page inner-course-not-found">
        <p className="w1-eyebrow">Courses</p>
        <h1>Course not found</h1>
        <p>Browse the available courses.</p>
        <Link className="w1-button w1-button--primary" to="/courses">
          All courses <ArrowRight aria-hidden="true" />
        </Link>
      </div>
    )
  }

  return <CourseDetails course={course} />
}

function CourseDetails({ course }: { course: CoursePackage }) {
  const copy = site.innerPages.courseDetail
  const facts = copy.packages.find((item) => item.slug === course.slug)
  const steps = course.slug === 'car-licence' ? copy.steps : copy.steps.slice(0, 3)

  return (
    <div className="inner-page inner-course-detail">
      <Link className="inner-back-link" to="/courses">
        <ArrowLeft aria-hidden="true" />
        All courses
      </Link>
      <header className="inner-page-header">
        <p className="w1-eyebrow">{course.code} · {course.category === 'beginner' ? 'New learners' : 'Already licensed'}</p>
        <h1>{course.name}</h1>
        <p>{copy.intro}</p>
      </header>

      <div className="inner-course-detail-layout">
        <div className="inner-course-detail-content">
          <section className="inner-detail-section">
            <h2>{copy.included}</h2>
            <ul className="inner-fact-list">
              {(facts?.included ?? ['TODO: Add course inclusions.']).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="inner-detail-section">
            <h2>{copy.notIncluded}</h2>
            <ul className="inner-fact-list">
              {(facts?.notIncluded ?? ['TODO: Confirm what is not included.']).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="inner-detail-section">
            <h2>{copy.howItWorks}</h2>
            <ol className="inner-numbered-steps">
              {steps.map((step, index) => (
                <li key={step.title}>
                  <span>{index + 1}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside aria-label={`${course.name} price`} className="inner-price-panel">
          <p className="w1-eyebrow">Price</p>
          <h2>{course.name}</h2>
          <dl>
            <div>
              <dt>{copy.schoolFee}</dt>
              <dd>{course.price}</dd>
            </div>
            <div>
              <dt>{copy.governmentFee}</dt>
              <dd>{copy.billedSeparately}</dd>
            </div>
          </dl>
          <Link className="w1-button w1-button--enrol w1-button--public" to="/enrol">
            Enrol <ArrowRight aria-hidden="true" />
          </Link>
        </aside>
      </div>
    </div>
  )
}

export default CourseDetailPage
