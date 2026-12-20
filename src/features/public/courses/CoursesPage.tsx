import { ArrowDown, Bike, CarFront, Check, CircleHelp, Gauge, IdCard, Target, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { site } from '@/content/site'
import { CoursesStatus } from './CoursesStatus'
import { useCourses, type Course } from './useCourses'
import '@/styles/public-inner.css'

type QuizKey = 'licence' | 'vehicle' | 'confidence' | 'goal'
type QuizAnswers = Partial<Record<QuizKey, string>>

const quizSteps: {
  key: QuizKey
  icons: LucideIcon[]
}[] = [
  { key: 'licence', icons: [CircleHelp, IdCard] },
  { key: 'vehicle', icons: [Bike, CarFront] },
  { key: 'confidence', icons: [CircleHelp, Gauge, Check] },
  { key: 'goal', icons: [IdCard, Gauge, Target] },
]

function filterCourses(courses: Course[], answers: QuizAnswers) {
  return courses.filter((course) => {
    if (answers.licence && course.category !== answers.licence) return false
    if (answers.vehicle && course.vehicle !== answers.vehicle) return false
    if (answers.confidence && !course.confidenceLevels.some((level) => level === answers.confidence)) return false
    if (answers.goal && !course.goals.some((goal) => goal === answers.goal)) return false
    return true
  })
}

function CourseRow({ course }: { course: Course }) {
  return (
    <tr className="inner-course-row">
      <th scope="row">
        <Link className="inner-course-row__detail" to={`/courses/${course.slug}`}>
          {course.name}
        </Link>
      </th>
      <td>{course.lessonCount} {course.lessonCount === 1 ? 'lesson' : 'lessons'}</td>
      <td>{course.lessonDurationMinutes} min{course.lessonCount === 1 ? '' : ' each'}</td>
      <td className="inner-course-row__price">{course.price}</td>
      <td>
        <Link className="inner-course-row__enrol w1-button w1-button--primary" to="/enrol">
          {site.innerPages.courses.columns.enrol}
        </Link>
      </td>
    </tr>
  )
}

function CoursesPage() {
  const { data: courses, error, refetch } = useCourses()
  const [activeStep, setActiveStep] = useState(0)
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const currentStep = quizSteps[activeStep]
  const currentCopy = site.courseFinder.steps[activeStep]
  const matchingCourses = filterCourses(courses ?? [], answers)
  const beginnerCourses = matchingCourses.filter((course) => course.category === 'beginner')
  const refresherCourses = matchingCourses.filter((course) => course.category === 'refresher')

  const chooseAnswer = (value: string) => {
    const updatedAnswers = { ...answers, [currentStep.key]: value }
    for (const laterStep of quizSteps.slice(activeStep + 1)) {
      delete updatedAnswers[laterStep.key]
    }
    setAnswers(updatedAnswers)
    setActiveStep((step) => Math.min(step + 1, quizSteps.length - 1))
  }

  const skipQuestions = () => {
    setAnswers({})
    setActiveStep(0)
  }

  return (
    <div className="inner-page inner-courses-page">
      <header className="inner-page-header">
        <p className="w1-eyebrow">{site.courseFinder.eyebrow}</p>
        <h1>{site.innerPages.courses.title}</h1>
        <p>{site.innerPages.courses.description}</p>
      </header>

      <section aria-labelledby="course-list-title" className="inner-course-tables" id="course-list">
        <h2 className="sr-only" id="course-list-title">{site.innerPages.courses.title}</h2>
        {!courses && <CoursesStatus error={error} onRetry={refetch} />}
        {beginnerCourses.length > 0 && (
          <CourseGroup courses={beginnerCourses} title={site.innerPages.courses.newLearners} />
        )}
        {refresherCourses.length > 0 && (
          <CourseGroup courses={refresherCourses} title={site.innerPages.courses.alreadyLicensed} />
        )}
        {courses && matchingCourses.length === 0 && (
          <div className="inner-course-empty">
            <p>{site.courseFinder.noMatch}</p>
            <span>{site.courseFinder.noMatchHint}</span>
            <button className="w1-button w1-button--secondary" onClick={skipQuestions} type="button">
              {site.courseFinder.clear}
            </button>
          </div>
        )}
      </section>

      <section aria-label={site.courseFinder.ariaLabel} className="inner-course-finder">
        <header className="inner-course-finder__heading">
          <h2>{site.innerPages.courses.finderTitle}</h2>
          <p>{site.innerPages.courses.finderDescription}</p>
        </header>
        <div className="public-course-quiz">
          <div className="public-course-quiz-progress">
              <div aria-label={`Step ${activeStep + 1} of ${quizSteps.length}`} className="public-course-quiz-dots">
                {quizSteps.map((step, index) => (
                  <button
                    aria-current={index === activeStep ? 'step' : undefined}
                    aria-label={`${site.courseFinder.stepLabel} ${index + 1}: ${site.courseFinder.steps[index].title}`}
                    className={index === activeStep ? 'is-current' : index < activeStep ? 'is-complete' : ''}
                    disabled={index > activeStep}
                    key={step.key}
                    onClick={() => setActiveStep(index)}
                    type="button"
                  />
                ))}
              </div>
              <p>{site.courseFinder.stepLabel} {activeStep + 1} OF {quizSteps.length}</p>
              <span>{site.courseFinder.stepLabel} {activeStep + 1}</span>
            </div>

            <div aria-live="polite">
              <h2>{currentCopy.title}</h2>
              <div className="public-course-quiz-options">
                {currentCopy.options.map((option, index) => {
                  const Icon = currentStep.icons[index]
                  const selected = answers[currentStep.key] === option.value
                  return (
                    <button
                      aria-pressed={selected}
                      className={`public-course-quiz-option${selected ? ' is-selected' : ''}`}
                      key={option.value}
                      onClick={() => chooseAnswer(option.value)}
                      type="button"
                    >
                      <span className="public-course-quiz-option-icon">
                        <Icon aria-hidden="true" />
                      </span>
                      <span className="public-course-quiz-option-title">{option.title}</span>
                      <span className="public-course-quiz-option-description">{option.description}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          <div className="public-course-quiz-footer">
              <button
                className="public-course-quiz-back"
                disabled={activeStep === 0}
                onClick={() => setActiveStep((step) => Math.max(0, step - 1))}
                type="button"
              >
                {site.courseFinder.back}
              </button>
              <a className="public-course-skip" href="#course-list" onClick={skipQuestions}>
                {site.courseFinder.skip} <ArrowDown aria-hidden="true" className="size-4" />
              </a>
          </div>
        </div>
      </section>
    </div>
  )
}

function CourseGroup({ courses, title }: { courses: Course[]; title: string }) {
  return (
    <section aria-label={title} className="inner-course-group">
      <h2>{title}</h2>
      <div className="inner-course-table-wrap">
        <table className="inner-course-table">
          <thead>
            <tr>
              <th scope="col">{site.innerPages.courses.columns.course}</th>
              <th scope="col">{site.innerPages.courses.columns.lessons}</th>
              <th scope="col">{site.innerPages.courses.columns.duration}</th>
              <th scope="col">{site.innerPages.courses.columns.price}</th>
              <th scope="col">{site.innerPages.courses.columns.enrol}</th>
            </tr>
          </thead>
          <tbody>
            {courses.map((course) => <CourseRow course={course} key={course.slug} />)}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default CoursesPage
