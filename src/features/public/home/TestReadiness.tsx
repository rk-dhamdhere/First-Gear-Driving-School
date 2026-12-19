const confidencePoints = [
  {
    title: 'Mock tests, not guesswork',
    description: 'Practise your test routine ahead of time, so test day feels familiar.',
  },
  {
    title: 'Same pattern as the exam',
    description: 'Repeat key manoeuvres and road decisions until they feel natural.',
  },
  {
    title: 'Instructor beside you',
    description: 'Get calm, one-to-one feedback while you practise.',
  },
]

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
            stroke="#ffcf19"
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
        <p className="public-eyebrow">READY FOR THE ROAD · FIRSTGEAR</p>
        <h2 id="test-readiness-title">Pass your driving test on the first attempt.</h2>
        <p className="public-test-intro">
          We build the skills behind safe, steady driving through focused practice and feedback.
          By test day, you&apos;ve already worked through the manoeuvres and decisions that matter.
        </p>
        <div className="public-test-points">
          {confidencePoints.map((point) => (
            <article key={point.title}>
              <h3>{point.title}</h3>
              <p>{point.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export default TestReadiness
