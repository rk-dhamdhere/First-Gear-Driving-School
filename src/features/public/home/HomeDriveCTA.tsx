import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

function HomeDriveCTA() {
  return (
    <section aria-labelledby="home-drive-cta-title" className="public-drive-cta">
      <div aria-hidden="true" className="public-drive-cta-backdrop">
        <svg preserveAspectRatio="xMidYMid slice" viewBox="0 0 1440 620">
          <defs>
            <linearGradient id="drive-cta-road" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor="#383a3f" />
              <stop offset="1" stopColor="#18181a" />
            </linearGradient>
            <linearGradient id="drive-cta-shade" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#18181a" stopOpacity=".96" />
              <stop offset=".58" stopColor="#18181a" stopOpacity=".6" />
              <stop offset="1" stopColor="#18181a" stopOpacity=".32" />
            </linearGradient>
          </defs>
          <rect fill="#232529" height="620" width="1440" />
          <path d="M-90 545C250 260 555 198 885 275s497 189 720-74v500H-90z" fill="#2c2e33" />
          <path d="M-60 585C240 313 559 256 873 325s487 171 713-64" fill="none" stroke="url(#drive-cta-road)" strokeLinecap="round" strokeWidth="250" />
          <path className="public-drive-cta-route" d="M-60 585C240 313 559 256 873 325s487 171 713-64" fill="none" stroke="#ffc900" strokeDasharray="18 34" strokeLinecap="round" strokeWidth="5" />
          <path d="M-80 525C230 248 556 185 890 258s498 185 728-78" fill="none" stroke="#f3f2ee" strokeOpacity=".24" strokeWidth="4" />
          <path d="M-55 642C254 364 563 312 857 392s480 158 703-51" fill="none" stroke="#f3f2ee" strokeOpacity=".2" strokeWidth="4" />
          <rect fill="url(#drive-cta-shade)" height="620" width="1440" />
        </svg>
      </div>
      <div className="public-container public-drive-cta-inner">
        <p className="public-eyebrow">YOUR NEXT STEP · FIRSTGEAR</p>
        <h2 id="home-drive-cta-title">Ready for your first drive?</h2>
        <div className="public-drive-cta-actions">
          <span className="public-drive-cta-chip">
            <span aria-hidden="true" />
            1-on-1 training · home pick-up
          </span>
          <Link className="fg-button fg-button-primary" to="/enrol">
            Enrol a course <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}

export default HomeDriveCTA
