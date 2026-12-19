import { ArrowRight, BookOpen } from 'lucide-react'
import { Link } from 'react-router-dom'

interface PublicPageStubProps {
  title: string
  description: string
  eyebrow?: string
}

export function PublicPageStub({
  title,
  description,
  eyebrow = 'FirstGear · Your journey',
}: PublicPageStubProps) {
  return (
    <section className="public-container public-page-stub">
      <p className="public-eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p className="public-page-description">{description}</p>
      <div className="public-stub-panel">
        <div className="public-stub-icon"><BookOpen aria-hidden="true" /></div>
        <div>
          <h2>More details are on the way.</h2>
          <p>We&apos;re putting together clear, helpful information for your next step with FirstGear.</p>
          <Link className="public-text-link" to="/contact">
            Get in touch <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}
