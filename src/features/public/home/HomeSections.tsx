import { Link } from 'react-router-dom'
import { site } from '@/content/site'
import { drivingSyllabus } from '@/data/drivingSyllabus'
import { CoursesStatus } from '@/features/public/courses/CoursesStatus'
import { useCourses } from '@/features/public/courses/useCourses'
import '@/styles/home.css'

const copy = site.home

/** The courses as a road sign: the place on the left, the number on the right. */
function CourseBoard() {
  const { data: courses, error, refetch } = useCourses()

  return (
    <section aria-labelledby="home-courses-title" className="home-section">
      <header className="home-section__head">
        <h2 id="home-courses-title">{copy.courses.title}</h2>
        <p>{copy.courses.description}</p>
      </header>
      {courses ? (
        <ul className="home-board">
          {courses.map((course) => (
            <li key={course.slug}>
              <Link to={`/courses/${course.slug}`}>
                <strong>{course.name}</strong>
                <span>{course.lessonCount === 1 ? '1 lesson' : `${course.lessonCount} lessons`}, {course.lessonDurationMinutes} min{course.lessonCount === 1 ? '' : ' each'}</span>
                <b>{course.price}</b>
              </Link>
            </li>
          ))}
        </ul>
      ) : <CoursesStatus error={error} onRetry={refetch} />}
      <p className="home-board-note">{copy.courses.priceNote}</p>
    </section>
  )
}

function Steps() {
  return (
    <section aria-labelledby="home-steps-title" className="home-band">
      <div className="home-section home-split">
        <h2 id="home-steps-title">{copy.steps.title}</h2>
        <ol className="home-steps">
          {copy.steps.items.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function SyllabusIndex() {
  return (
    <section aria-labelledby="home-syllabus-title" className="home-section">
      <header className="home-section__head">
        <h2 id="home-syllabus-title">{copy.syllabus.title}</h2>
        <p>{copy.syllabus.description} <Link to="/syllabus">{copy.syllabus.link}</Link></p>
      </header>
      <ol className="home-chapters">
        {drivingSyllabus.map((chapter) => (
          <li key={chapter.slug}>
            <Link to={`/syllabus/${chapter.slug}`}>
              <strong>{chapter.title}</strong>
              <span>{chapter.drills.length} drills</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}

function EnrolBand() {
  return (
    <section aria-labelledby="home-enrol-title" className="home-enrol">
      <div className="home-section home-enrol__inner">
        <div>
          <h2 id="home-enrol-title">{copy.cta.title}</h2>
          <p>{copy.cta.description}</p>
        </div>
        <div className="home-enrol__actions">
          <Link className="w1-button w1-button--primary w1-button--public" to="/enrol">{site.navigation.enrol}</Link>
          <Link to="/contact">{copy.cta.contact}</Link>
        </div>
      </div>
    </section>
  )
}

export default function HomeSections() {
  return (
    <div className="home-sections">
      <CourseBoard />
      <Steps />
      <SyllabusIndex />
      <EnrolBand />
    </div>
  )
}
