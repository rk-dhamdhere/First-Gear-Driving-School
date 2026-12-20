import { ArrowRight, BookOpen } from 'lucide-react'
import { Link } from 'react-router-dom'
import { site } from '@/content/site'

interface PublicPageStubProps {
  title: string
  description: string
  eyebrow?: string
}

export function PublicPageStub({
  title,
  description,
  eyebrow = site.pages.stubEyebrow,
}: PublicPageStubProps) {
  return (
    <section className="public-container public-page-stub">
      <p className="public-eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p className="public-page-description">{description}</p>
      <div className="public-stub-panel">
        <div className="public-stub-icon"><BookOpen aria-hidden="true" /></div>
        <div>
          <h2>{site.pages.stubTitle}</h2>
          <p>{site.pages.stubDescription}</p>
          <Link className="public-text-link" to="/contact">
            {site.pages.contactAction} <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}
