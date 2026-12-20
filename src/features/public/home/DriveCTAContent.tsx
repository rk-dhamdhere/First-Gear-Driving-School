import type { Ref } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { site } from '@/content/site'

interface DriveCTAContentProps {
  rootRef?: Ref<HTMLElement>
}

export default function DriveCTAContent({ rootRef }: DriveCTAContentProps) {
  const cta = site.home.cta

  return (
    <section aria-labelledby="home-drive-cta-title" className="public-drive-cta" ref={rootRef}>
      <img
        alt=""
        aria-hidden="true"
        className="public-drive-cta-photo"
        decoding="async"
        loading="lazy"
        onError={(event) => { event.currentTarget.hidden = true }}
        src={cta.photo}
      />
      <div aria-hidden="true" className="public-drive-cta-shade" />
      <div className="public-container public-drive-cta-inner">
        <p className="public-eyebrow">{cta.eyebrow}</p>
        <h2 id="home-drive-cta-title">{cta.title}</h2>
        <Link className="fg-button fg-button-primary" to="/enrol">
          {cta.action} <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </div>
    </section>
  )
}
