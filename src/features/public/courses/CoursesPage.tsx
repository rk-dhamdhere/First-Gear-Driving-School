import { ArrowDown, ArrowRight, Bike, CarFront, Check, CircleHelp, Gauge, IdCard, Target, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'
import { Ribbon } from '@/components/design-system/components'
import { CoursesStatus } from './CoursesStatus'
import { useCourses, type Course } from './useCourses'

type QuizKey = 'licence' | 'vehicle' | 'confidence' | 'goal'
type QuizAnswers = Partial<Record<QuizKey, string>>

const quizSteps: {
  key: QuizKey
  title: string
  options: { value: string; title: string; description: string; icon: LucideIcon }[]
}[] = [
  {
    key: 'licence',
    title: 'Do you already have a driving licence?',
    options: [
      {
        value: 'beginner',
        title: 'No licence yet',
        description: 'Start from zero — learner licence support through to the driving test.',
        icon: CircleHelp,
      },
      {
        value: 'refresher',
        title: 'I already have a licence',
        description: 'Brush up rusty skills, or practise a manoeuvre until it feels natural.',
        icon: IdCard,
      },
    ],
  },
  {
    key: 'vehicle',
    title: 'Which vehicle would you like to learn in?',
    options: [
      {
        value: 'bike',
        title: 'Two-wheeler',
        description: 'Build balance, control, and safe riding habits.',
        icon: Bike,
      },
      {
        value: 'car',
        title: 'Car',
        description: 'Get comfortable behind the wheel, one lesson at a time.',
        icon: CarFront,
      },
    ],
  },
  {
    key: 'confidence',
    title: 'How confident do you feel on the road?',
    options: [
      {
        value: 'new',
        title: 'I’m new to driving',
        description: 'I’d like to start with the fundamentals.',
        icon: CircleHelp,
      },
      {
        value: 'some-experience',
        title: 'I have some experience',
        description: 'I want to make my driving feel more consistent.',
        icon: Gauge,
      },
      {
        value: 'returning',
        title: 'I’m returning after a break',
        description: 'I’d like a calm refresher before driving more.',
        icon: Check,
      },
    ],
  },
  {
    key: 'goal',
    title: 'What would you like to work towards?',
    options: [
      {
        value: 'licence',
        title: 'Get my licence',
        description: 'Build the skills and guidance for the next step.',
        icon: IdCard,
      },
      {
        value: 'confidence',
        title: 'Feel more confident',
        description: 'Get steady with everyday roads and traffic.',
        icon: Gauge,
      },
      {
        value: 'skills',
        title: 'Practise a specific skill',
        description: 'Focus on the parts of driving I want to improve.',
        icon: Target,
      },
    ],
  },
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
  const VehicleIcon = course.vehicle === 'bike' ? Bike : CarFront

  return (
    <article className="public-course-row">
      <span className="public-course-row-code">{course.code}</span>
      <span aria-hidden="true" className="public-course-row-vehicle">
        <VehicleIcon />
      </span>
      <div className="public-course-row-info">
        <div className="public-course-row-title">
          <h3>{course.name}</h3>
          {publicSite.offer.enabled && <Ribbon>{publicSite.offer.freeSessionLabel}</Ribbon>}
        </div>
        <p>{course.subtitle}</p>
      </div>
      <span className="public-course-row-hours">{course.durationLabel}</span>
      <strong className="public-course-row-price">{course.price}</strong>
      <Link className="public-course-row-details" to={`/courses/${course.slug}`}>
        Details
      </Link>
      <Link className="public-course-row-enrol" to="/enrol">
        Enrol <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </article>
  )
}

function CoursesPage() {
  const [activeStep, setActiveStep] = useState(0)
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const currentStep = quizSteps[activeStep]
  const { data: courses, error, refetch } = useCourses()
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
    <>
      <section aria-label="Course finder" className="public-course-finder">
        <div className="public-course-finder-inner">
          <div className="public-course-quiz">
            <div className="public-course-quiz-progress">
              <div aria-label={`Step ${activeStep + 1} of ${quizSteps.length}`} className="public-course-quiz-dots">
                {quizSteps.map((step, index) => (
                  <button
                    aria-current={index === activeStep ? 'step' : undefined}
                    aria-label={`Go to step ${index + 1}: ${step.title}`}
                    className={index === activeStep ? 'is-current' : index < activeStep ? 'is-complete' : ''}
                    disabled={index > activeStep}
                    key={step.key}
                    onClick={() => setActiveStep(index)}
                    type="button"
                  />
                ))}
              </div>
              <p>STEP {activeStep + 1} OF {quizSteps.length}</p>
              <span>STEP {activeStep + 1}</span>
            </div>

            <div aria-live="polite">
              <h1>{currentStep.title}</h1>
              <div className="public-course-quiz-options">
                {currentStep.options.map((option) => {
                  const Icon = option.icon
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
                Back
              </button>
              <a className="public-course-skip" href="#course-list" onClick={skipQuestions}>
                Skip the questions – view all courses <ArrowDown aria-hidden="true" className="size-4" />
              </a>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="course-list-title" className="public-courses-list-section" id="course-list">
        <div className="public-container">
          <p className="public-eyebrow">TAILORED FOR YOU</p>
          <div className="public-courses-list-heading">
            <h2 id="course-list-title">Courses shaped around how you drive.</h2>
            {Object.keys(answers).length > 0 && (
              <button className="public-course-reset" onClick={skipQuestions} type="button">
                Clear answers
              </button>
            )}
          </div>
          {beginnerCourses.length > 0 && (
            <CourseGroup courses={beginnerCourses} title="Beginner courses" />
          )}
          {refresherCourses.length > 0 && (
            <CourseGroup courses={refresherCourses} title="Already licensed – Refresher courses" />
          )}
          {!courses && <CoursesStatus error={error} onRetry={refetch} />}
          {courses && matchingCourses.length === 0 && (
            <div className="public-course-empty">
              <p>No course matches all of those answers yet.</p>
              <span>Change an answer or clear your choices to see the full course list.</span>
              <button className="public-course-reset" onClick={skipQuestions} type="button">
                Clear answers
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  )
}

function CourseGroup({ courses, title }: { courses: Course[]; title: string }) {
  return (
    <section aria-label={title} className="public-course-list-group">
      <h3>{title}</h3>
      <div className="public-course-rows">
        {courses.map((course) => <CourseRow course={course} key={course.slug} />)}
      </div>
    </section>
  )
}

export default CoursesPage
