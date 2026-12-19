import { BriefcaseBusiness, Camera, Mail, MessageCircle, Phone, Play, UsersRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'
import BrandMark from './BrandMark'

type SocialName = (typeof publicSite.socials)[number]['label']

const socialIcons = {
  Instagram: Camera,
  Facebook: UsersRound,
  YouTube: Play,
  LinkedIn: BriefcaseBusiness,
} satisfies Record<SocialName, typeof Camera>

interface PublicFooterProps {
  tone: 'dark' | 'light'
}

export default function PublicFooter({ tone }: PublicFooterProps) {
  const { contact } = publicSite
  const contactTarget = contact.formHref

  return (
    <footer className={`public-footer public-footer--${tone}`}>
      <div className="public-footer-inner">
        <div className="public-footer-brand">
          <BrandMark badge />
          <p>{publicSite.brand.tagline}</p>
          <div aria-label="Social media" className="public-socials">
            {publicSite.socials.map((social) => {
              const Icon = socialIcons[social.label]
              return social.href ? (
                <a aria-label={social.label} href={social.href} key={social.label} rel="noreferrer" target="_blank">
                  <Icon aria-hidden="true" />
                </a>
              ) : (
                <span aria-label={`${social.label} link to be configured`} key={social.label} title={social.label}>
                  <Icon aria-hidden="true" />
                </span>
              )
            })}
          </div>
        </div>

        <FooterColumn heading="Learn">
          {publicSite.courses.map((course) => (
            <Link key={course.slug} to={`/courses/${course.slug}`}>{course.title}</Link>
          ))}
          <Link to="/syllabus">Syllabus</Link>
        </FooterColumn>

        <FooterColumn heading="Company">
          {publicSite.companyLinks.map((item) => (
            <Link key={item.href} to={item.href}>{item.label}</Link>
          ))}
        </FooterColumn>

        <FooterColumn heading="Legal">
          {publicSite.legalLinks.map((item) => (
            <Link key={item.href} to={item.href}>{item.label}</Link>
          ))}
        </FooterColumn>

        <FooterColumn heading="Contact">
          <a href={contact.phoneHref || contactTarget}>
            <Phone aria-hidden="true" />
            {contact.phoneDisplay}
          </a>
          <a href={contact.whatsappHref || contactTarget}>
            <MessageCircle aria-hidden="true" />
            WhatsApp
          </a>
          <Link to={contact.formHref}>
            <Mail aria-hidden="true" />
            Contact form
          </Link>
        </FooterColumn>
      </div>

      <div className="public-footer-bottom">
        <span>© {publicSite.brand.copyrightYear} {publicSite.brand.copyright}</span>
        <span>Made for the road ahead.</span>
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
