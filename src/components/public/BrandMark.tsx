import { Link } from 'react-router-dom'
import { site } from '@/content/site'

export default function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <Link aria-label={`${site.brand.name} home`} className="public-brand" to="/">
      {compact ? (
        <>
          <img alt="" className="public-brand-mark" height={40} src="/logo-mark.png" width={40} />
          <span className="public-brand-name">{site.brand.name}</span>
        </>
      ) : (
        // If the image cannot load, the browser shows the name in its place.
        <img alt={site.brand.name} className="public-brand-logo" height={450} src="/logo.webp" width={480} />
      )}
    </Link>
  )
}
