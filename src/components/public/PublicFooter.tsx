import { Mail } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { site } from '@/content/site'
import BrandMark from './BrandMark'

interface PublicFooterProps {
  tone: 'dark' | 'light'
}

export default function PublicFooter({ tone }: PublicFooterProps) {
  return (
    <footer className={`public-footer public-footer--${tone}`}>
      <div className="public-footer-inner">
        <div className="public-footer-brand">
          <BrandMark compact />
          <p>{site.brand.tagline}</p>
        </div>

        <FooterColumn heading={site.footer.learn}>
          {site.courses.map((course) => (
            <Link key={course.slug} to={`/courses/${course.slug}`}>{course.title}</Link>
          ))}
          <Link to="/syllabus">{site.footer.syllabus}</Link>
        </FooterColumn>

        <FooterColumn heading={site.footer.company}>
          {site.companyLinks.map((item) => (
            <Link key={item.href} to={item.href}>{item.label}</Link>
          ))}
        </FooterColumn>

        <FooterColumn heading={site.footer.legal}>
          {site.legalLinks.map((item) => (
            <Link key={item.href} to={item.href}>{item.label}</Link>
          ))}
        </FooterColumn>

        <FooterColumn heading={site.footer.contact}>
          <Link to={site.contact.formHref}>
            <Mail aria-hidden="true" />
            {site.footer.contactForm}
          </Link>
        </FooterColumn>
      </div>

      <div className="public-footer-bottom">
        <span>© {site.brand.copyrightYear} {site.brand.copyright}</span>
        <span>{site.footer.madeForTheRoad}</span>
      </div>
    </footer>
  )
}

function FooterColumn({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="public-footer-column">
      <h2>{heading}</h2>
      <div>{children}</div>
    </section>
  )
}
