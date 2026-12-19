import { MessageCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'

export default function FloatingWhatsApp() {
  const { whatsappHref, formHref } = publicSite.contact
  const label = 'Contact FirstGear on WhatsApp'

  if (whatsappHref) {
    return (
      <a
        aria-label={label}
        className="public-whatsapp"
        href={whatsappHref}
        rel="noreferrer"
        target="_blank"
      >
        <MessageCircle aria-hidden="true" />
      </a>
    )
  }

  return (
    <Link aria-label={`${label} — contact details coming soon`} className="public-whatsapp" to={formHref}>
      <MessageCircle aria-hidden="true" />
    </Link>
  )
}
