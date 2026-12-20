import { MessageCircle } from 'lucide-react'
import { site } from '@/content/site'

export default function FloatingWhatsApp() {
  if (!site.contact.whatsappHref) return null
  return (
    <a
      aria-label="Contact FirstGear on WhatsApp"
      className="public-whatsapp"
      href={site.contact.whatsappHref}
      rel="noreferrer"
      target="_blank"
    >
      <MessageCircle aria-hidden="true" />
    </a>
  )
}
