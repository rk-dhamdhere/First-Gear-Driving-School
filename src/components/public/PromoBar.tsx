import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'

export default function PromoBar() {
  const { offer } = publicSite

  if (!offer.enabled) return null

  return (
    <aside aria-label={offer.label} className="fg-promo-bar public-promo">
      <Link className="fg-promo-inner public-promo-inner" to={offer.href}>
        <span aria-hidden="true" className="public-promo-sparkle">✦</span>
        <span className="fg-promo-label">{offer.label}</span>
        <span>{offer.message}</span>
        <span className="fg-promo-chip">{offer.endLabel}</span>
        <span className="public-promo-action">
          {offer.action}
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </span>
      </Link>
    </aside>
  )
}
