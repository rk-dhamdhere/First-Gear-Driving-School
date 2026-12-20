import { useRef } from 'react'
import { ArrowRight, BookOpen, CarFront, Check, ClipboardCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import Stagger from '@/components/public/motion/Stagger'
import { site } from '@/content/site'
import { prefersReducedMotion } from '@/lib/motion'

const icons = [ClipboardCheck, BookOpen, CarFront, Check]
gsap.registerPlugin(useGSAP)

function JourneyTimeline() {
  const timeline = useRef<HTMLOListElement>(null)

  useGSAP(() => {
    const list = timeline.current
    if (!list || prefersReducedMotion()) return

    gsap.fromTo(list, { '--journey-line-progress': 0 }, {
      '--journey-line-progress': 1,
      ease: 'none',
      scrollTrigger: {
        trigger: list,
        start: 'top 85%',
        end: 'bottom 40%',
        scrub: true,
      },
    })
  }, { scope: timeline })

  return (
    <section aria-labelledby="journey-title" className="public-journey">
      <div className="public-journey-inner">
        <p className="public-eyebrow">{site.home.journey.eyebrow}</p>
        <h2 id="journey-title">{site.home.journey.title}</h2>
        <div aria-label={site.home.journey.ariaLabel} className="public-journey-scroll" data-lenis-prevent role="region" tabIndex={0}>
          <Stagger
            as="ol"
            className="public-journey-timeline"
            onRoot={(element) => {
              if (element instanceof HTMLOListElement) timeline.current = element
            }}
            selector=".public-journey-step"
          >
            {site.home.journey.steps.map((step, index) => {
              const Icon = icons[index]
              return (
                <li className="public-journey-step" key={step.title}>
                  <span className="public-journey-number">{String(index + 1).padStart(2, '0')}</span>
                  <span aria-hidden="true" className={`public-journey-dot${index === 0 ? ' is-current' : ''}`} />
                  <span className={`public-journey-status${index === 0 ? ' is-current' : ''}`}>
                    {index === 0 && <><span aria-hidden="true" />{site.home.journey.current}</>}
                  </span>
                  <Icon aria-hidden="true" className="public-journey-icon" />
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                  {index === 0 && (
                    <Link className="public-journey-cta" to="/enrol">
                      {site.home.journey.enrol} <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  )}
                </li>
              )
            })}
          </Stagger>
        </div>
      </div>
    </section>
  )
}

export default JourneyTimeline
