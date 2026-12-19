import { ArrowRight, BookOpen, CarFront, Check, ClipboardCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

const steps = [
  {
    title: 'Enrol',
    description: 'Choose a course that fits your goals and where you want to go.',
    icon: ClipboardCheck,
  },
  {
    title: 'Get your learner licence',
    description: 'Get clear guidance as you prepare for your learner licence.',
    icon: BookOpen,
  },
  {
    title: 'Train on real roads',
    description: 'Build confidence with personal practice at your pace.',
    icon: CarFront,
  },
  {
    title: 'Pass the driving test and get your licence',
    description: 'Bring your skills together and head into test day ready.',
    icon: Check,
  },
]

function JourneyTimeline() {
  return (
    <section aria-labelledby="journey-title" className="public-journey">
      <div className="public-journey-inner">
        <p className="public-eyebrow">YOUR JOURNEY</p>
        <h2 id="journey-title">One clear path to your licence.</h2>
        <div aria-label="Four steps to your driving licence" className="public-journey-scroll" role="region" tabIndex={0}>
          <ol className="public-journey-timeline">
            {steps.map((step, index) => {
              const Icon = step.icon
              return (
                <li className="public-journey-step" key={step.title}>
                  <span className="public-journey-number">{String(index + 1).padStart(2, '0')}</span>
                  <span aria-hidden="true" className={`public-journey-dot${index === 0 ? ' is-current' : ''}`} />
                  <span className={`public-journey-status${index === 0 ? ' is-current' : ''}`}>
                    {index === 0 && (
                      <>
                        <span aria-hidden="true" />
                        YOU ARE HERE
                      </>
                    )}
                  </span>
                  <Icon aria-hidden="true" className="public-journey-icon" />
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                  {index === 0 && (
                    <Link className="public-journey-cta" to="/enrol">
                      Enrol a course <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </section>
  )
}

export default JourneyTimeline
