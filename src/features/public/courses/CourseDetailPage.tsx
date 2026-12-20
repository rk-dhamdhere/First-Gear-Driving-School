import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { site } from '@/content/site'
import { CoursesStatus } from './CoursesStatus'
import { useCourses, type Course } from './useCourses'
import '@/styles/public-inner.css'

function CourseDetailPage() {
  const { slug } = useParams()
  const { data: courses, error, refetch } = useCourses()
  const course = courses?.find((item) => item.slug === slug)

  if (!courses) return <div className="inner-page inner-course-detail"><CoursesStatus error={error} onRetry={refetch} /></div>

  if (!course) {
    return (
      <div className="inner-page inner-course-not-found">
        <h1>Course not found</h1>
        <p>Browse the available courses.</p>
        <Link className="w1-button w1-button--primary" to="/courses">
          All courses
        </Link>
      </div>
    )
  }

  return <CourseDetails course={course} />
}

function CourseDetails({ course }: { course: Course }) {
  const copy = site.innerPages.courseDetail
  const steps = course.slug === 'car-licence' ? copy.steps : copy.steps.slice(0, 3)

  return (
    <div className="inner-page inner-course-detail">
      <Link className="inner-back-link" to="/courses">
        <ArrowLeft aria-hidden="true" />
        All courses
      </Link>
      <header className="inner-page-header">
        <h1>{course.name}</h1>
        <p>{course.description}</p>
      </header>

      <div className="inner-course-detail-layout">
        <div className="inner-course-detail-content">
          <section className="inner-detail-section">
            <h2>{copy.included}</h2>
            <ul className="inner-fact-list">
              {course.inclusions.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="inner-detail-section">
            <h2>{copy.notIncluded}</h2>
            <ul className="inner-fact-list">
              {course.notIncluded.map((item) => (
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
          <h2>Price</h2>
          <dl>
            <div>
              <dt>{copy.schoolFee}</dt>
              <dd>{course.price}</dd>
            </div>
            <div>
              <dt>{site.enrol.gst}</dt>
              <dd>{copy.addedToFee}</dd>
            </div>
            <div>
              <dt>{copy.governmentFee}</dt>
              <dd>{copy.billedSeparately}</dd>
            </div>
          </dl>
          <Link className="w1-button w1-button--enrol w1-button--public" to={`/enrol?course=${course.slug}`}>
            Enrol in {course.name}
          </Link>
        </aside>
      </div>
    </div>
  )
}

export default CourseDetailPage
