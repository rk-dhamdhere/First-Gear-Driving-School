import { Check } from 'lucide-react'

const trustPoints = [
  '1-on-1',
  'Home pick-up',
  'Flexible slots',
  'Learner to licence',
]

function TrustStrip() {
  return (
    <section aria-label="FirstGear learning benefits" className="public-trust-strip">
      <ul className="public-trust-strip-inner">
        {trustPoints.map((point) => (
          <li key={point}>
            <span aria-hidden="true"><Check /></span>
            {point}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default TrustStrip
