import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import CompanyImagePlaceholder from './CompanyImagePlaceholder'

const values = [
  {
    number: '01',
    title: 'Patience before pressure',
    description: 'Progress looks different for everyone. We make room to practise, ask questions, and try again.',
  },
  {
    number: '02',
    title: 'Confidence through practice',
    description: 'Small, repeatable habits help turn a first lesson into steadier decisions on the road.',
  },
  {
    number: '03',
    title: 'Respect for every journey',
    description: 'New learner or returning driver, you deserve clear guidance and a learning pace that feels right.',
  },
]

function AboutPage() {
  return (
    <div className="public-about-page">
      <header className="public-about-hero">
        <CompanyImagePlaceholder className="public-about-hero-art" scene="hero" />
        <div className="public-about-hero-shade" />
        <div className="public-container public-about-hero-content">
          <p className="public-eyebrow">OUR STORY · PUNE</p>
          <h1>Better journeys start with a good first gear.</h1>
          <p>
            FirstGear Driving School is being built around a simple idea: learning to drive
            should feel clear, patient, and personal from the very first lesson.
          </p>
        </div>
      </header>

      <section aria-label="FirstGear lesson moments" className="public-container public-about-pair">
        <CompanyImagePlaceholder scene="lesson" />
        <CompanyImagePlaceholder scene="coach" />
      </section>

      <section aria-labelledby="about-firstgear-title" className="public-container public-about-story">
        <div>
          <p className="public-eyebrow">A GOOD PLACE TO BEGIN</p>
          <h2 id="about-firstgear-title">Learning the roads of Pune, one calm lesson at a time.</h2>
        </div>
        <div className="public-about-story-copy">
          <p>
            Pune is always in motion: busy junctions, changing lanes, quiet neighbourhood
            streets, and roads that ask you to stay observant. FirstGear is here to make
            that learning curve feel more manageable.
          </p>
          <p>
            Our aim is to help each learner build useful habits, understand the vehicle,
            and grow more comfortable with every drive. We want questions to be welcome
            and progress to be measured in confidence, not in how quickly you get there.
          </p>
        </div>
      </section>

      <section aria-labelledby="about-approach-title" className="public-container public-about-approach">
        <CompanyImagePlaceholder className="public-about-approach-art" scene="practice" />
        <div className="public-about-approach-copy">
          <p className="public-eyebrow">HOW WE TEACH</p>
          <h2 id="about-approach-title">Good instruction leaves room to think.</h2>
          <p>
            A lesson is more than moving a car from one place to another. It is a chance
            to practise observation, control, and sound decisions with someone beside you.
          </p>
          <p>
            FirstGear&apos;s story is still being written. The promise we want to keep is
            straightforward: teach with care, explain things clearly, and help you take
            the next step at your own pace.
          </p>
        </div>
      </section>

      <section aria-labelledby="about-values-title" className="public-about-values">
        <div className="public-container">
          <div className="public-about-values-heading">
            <p className="public-eyebrow">WHAT GUIDES US</p>
            <h2 id="about-values-title">The habits behind every good lesson.</h2>
          </div>
          <ol>
            {values.map((value) => (
              <li key={value.number}>
                <span>{value.number}</span>
                <h3>{value.title}</h3>
                <p>{value.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="about-cta-title" className="public-container public-about-cta">
        <div>
          <p className="public-eyebrow">YOUR NEXT STEP · FIRSTGEAR</p>
          <h2 id="about-cta-title">Ready to begin your driving journey?</h2>
        </div>
        <div className="public-about-cta-actions">
          <Link className="fg-button fg-button-primary" to="/enrol">
            Begin your training <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
          <Link className="fg-button fg-button-outline" to="/syllabus">
            See the syllabus <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </section>
    </div>
  )
}

export default AboutPage
