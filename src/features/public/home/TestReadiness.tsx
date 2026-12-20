import { site } from '@/content/site'
import Stagger from '@/components/public/motion/Stagger'

function TestReadiness() {
  return (
    <section aria-labelledby="test-readiness-title" className="public-test-readiness">
      <div aria-hidden="true" className="public-test-backdrop">
        <svg className="public-test-track" preserveAspectRatio="xMidYMid slice" viewBox="0 0 1440 760">
          <path
            className="public-test-road"
            d="M985-100V380h330v480"
            fill="none"
            stroke="#424448"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="190"
          />
          <path
            d="M985-100V380h330v480"
            fill="none"
            stroke="#696b70"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <path
            className="public-test-route"
            d="M985-100V380h330v480"
            fill="none"
            stroke="#8ec9a6"
            strokeDasharray="18 24"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="3"
          />
          <rect
            fill="none"
            height="188"
            rx="22"
            stroke="#67696d"
            strokeWidth="2"
            width="236"
            x="1032"
            y="286"
          />
          <path d="M1050 380h200" fill="none" stroke="#696b70" strokeDasharray="12 16" strokeWidth="2" />
        </svg>
        <div className="public-test-backdrop-shade" />
      </div>
      <div className="public-test-readiness-inner">
        <p className="public-eyebrow">{site.home.readiness.eyebrow}</p>
        <h2 id="test-readiness-title">{site.home.readiness.title}</h2>
        <p className="public-test-intro">{site.home.readiness.description}</p>
        <Stagger className="public-test-points" selector="article">
          {site.home.readiness.points.map((point) => (
            <article key={point.title}>
              <h3>{point.title}</h3>
              <p>{point.description}</p>
            </article>
          ))}
        </Stagger>
      </div>
    </section>
  )
}

export default TestReadiness
