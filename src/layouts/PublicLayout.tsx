import { Outlet, useLocation } from 'react-router-dom'
import FloatingWhatsApp from '@/components/public/FloatingWhatsApp'
import PromoBar from '@/components/public/PromoBar'
import PublicFooter from '@/components/public/PublicFooter'
import PublicHeader from '@/components/public/PublicHeader'
import '@/styles/public.css'

export default function PublicLayout() {
  const { pathname } = useLocation()
  const footerTone = pathname === '/' ? 'dark' : 'light'

  return (
    <div className="public-site">
      <a className="public-skip-link" href="#public-main">Skip to content</a>
      <PromoBar />
      <PublicHeader key={pathname} />
      <main id="public-main">
        <Outlet />
      </main>
      <PublicFooter tone={footerTone} />
      <FloatingWhatsApp />
    </div>
  )
}
