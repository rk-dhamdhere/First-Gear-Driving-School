import { Link } from 'react-router-dom'
import { site } from '@/content/site'

export default function BrandMark() {
  return (
    <Link aria-label={`${site.brand.name} home`} className="public-brand" to="/">
      <span className="public-brand-name">{site.brand.name}</span>
    </Link>
  )
}
