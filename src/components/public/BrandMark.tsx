import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'

interface BrandMarkProps {
  badge?: boolean
  showName?: boolean
}

export default function BrandMark({ badge = false, showName = true }: BrandMarkProps) {
  return (
    <Link aria-label={`${publicSite.brand.name} home`} className="public-brand" to="/">
      <span className={`public-brand-mark${badge ? ' public-brand-mark--badge' : ''}`} aria-hidden="true">
        FG
      </span>
      {showName && <span className="public-brand-name">{publicSite.brand.name}</span>}
    </Link>
  )
}
