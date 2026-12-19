import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'

const benefits = [
  'Personalised 1-on-1 training',
  'Home pick-up',
  'Limited seats',
]

function Hero() {
  return (
    <section aria-labelledby="home-hero-title" className="public-hero">
      <div className="public-hero-inner">
        <div className="public-hero-main">
          <div className="public-hero-copy public-hero-rise">
            <p className="public-hero-eyebrow">LEARN TO</p>
            <h1 id="home-hero-title">DRIVE</h1>
            <ul className="public-hero-benefits">
              {benefits.map((benefit) => (
                <li key={benefit}>
                  <span aria-hidden="true" />
                  {benefit}
                </li>
              ))}
            </ul>
            <p
              aria-label={`${publicSite.reviews.summary.rating} stars, ${publicSite.reviews.summary.count} Google reviews`}
              className="public-hero-rating"
            >
              <span>{publicSite.reviews.summary.rating}★</span>
              <span>{publicSite.reviews.summary.count} Google reviews</span>
            </p>
            <div className="public-hero-actions">
              <Link className="public-hero-cta" to="/enrol">
                Enrol a course <ArrowRight aria-hidden="true" className="size-5" />
              </Link>
              <Link className="public-hero-syllabus" to="/syllabus">See the syllabus</Link>
            </div>
          </div>

          <div className="public-hero-art public-hero-rise-delay">
            <svg aria-hidden="true" className="public-hero-shapes" preserveAspectRatio="xMidYMid slice" viewBox="0 0 900 600">
              <path d="M425 -25H930V625H220C325 535 355 445 385 330C410 230 405 85 425 -25Z" fill="#FFC900" />
              <rect fill="#FFFFFF" height="66" rx="14" transform="rotate(13 372 139)" width="66" x="344" y="106" />
              <rect fill="#FFFFFF" height="58" rx="13" transform="rotate(13 640 339)" width="58" x="613" y="310" />
              <rect fill="#FFFFFF" height="48" rx="12" transform="rotate(13 778 463)" width="48" x="756" y="439" />
              <rect fill="#FFE27A" height="45" rx="11" transform="rotate(13 302 253)" width="45" x="280" y="230" />
              <rect fill="#FFE27A" height="52" rx="12" transform="rotate(13 525 84)" width="52" x="499" y="58" />
            </svg>
            <DrivingCarIllustration />
          </div>
        </div>

        <div className="public-hero-bottom public-hero-rise-delay">
          <dl className="public-hero-stats">
            {publicSite.homeStats.map((stat) => (
              <div key={stat.label}>
                <dt>{stat.value}</dt>
                <dd>{stat.label}</dd>
              </div>
            ))}
          </dl>
          <div aria-label="Get the FirstGear app" className="public-app-badges">
            <StoreBadge href={publicSite.appLinks.appStoreHref} platform="app-store" />
            <StoreBadge href={publicSite.appLinks.googlePlayHref} platform="google-play" />
          </div>
        </div>
      </div>
    </section>
  )
}

function DrivingCarIllustration() {
  return (
    <svg
      aria-label="Illustration placeholder for a FirstGear driving lesson"
      className="public-hero-car"
      role="img"
      viewBox="0 0 920 560"
    >
      <ellipse cx="474" cy="483" fill="#18181A" opacity=".14" rx="346" ry="24" />
      <path
        d="m88 370 24-54c8-17 22-27 43-33l110-24 75-83c13-15 30-23 51-24l166-3c27 0 47 10 65 30l83 91 93 23c27 7 42 24 46 51l7 48-22 26H104l-18-22z"
        fill="#fff"
        stroke="#18181a"
        strokeLinejoin="round"
        strokeWidth="8"
      />
      <path
        d="m282 255 68-72c11-12 25-18 42-18l69-1v92H282Zm199 0v-91l70-1c19 0 34 8 47 23l62 69H481Z"
        fill="#33353a"
        stroke="#18181a"
        strokeLinejoin="round"
        strokeWidth="7"
      />
      <path d="M462 169v91" fill="none" stroke="#18181a" strokeWidth="7" />
      <path d="m302 272 474 0" fill="none" stroke="#e5e3de" strokeWidth="4" />
      <path d="M452 269v114m157-111 16 111" fill="none" stroke="#c8c8c5" strokeWidth="4" />
      <path d="M112 328h-23m718 2 38 11" fill="none" stroke="#18181a" strokeLinecap="round" strokeWidth="8" />
      <path d="M833 351h36q13 0 17 12l5 17h-57z" fill="#ffc900" />
      <path d="M90 367h55v-28h-42q-10 0-13 12z" fill="#ffc900" />
      <rect fill="#ffc900" height="16" rx="4" transform="rotate(-8 371 324)" width="23" x="360" y="316" />
      <rect fill="#ffc900" height="16" rx="4" transform="rotate(-8 402 320)" width="23" x="391" y="312" />
      <text fill="#18181a" fontFamily="Overpass, Arial, sans-serif" fontSize="18" fontWeight="800" letterSpacing="2" x="340" y="356">
        FIRSTGEAR
      </text>
      <circle cx="267" cy="407" fill="#18181a" r="67" />
      <circle cx="267" cy="407" fill="#f3f2ee" r="34" />
      <circle cx="267" cy="407" fill="#b9b9b5" r="13" />
      <circle cx="681" cy="407" fill="#18181a" r="67" />
      <circle cx="681" cy="407" fill="#f3f2ee" r="34" />
      <circle cx="681" cy="407" fill="#b9b9b5" r="13" />
      <path d="M108 390h812" fill="none" stroke="#18181a" strokeWidth="8" />
    </svg>
  )
}

function StoreBadge({ href, platform }: { href: string; platform: 'app-store' | 'google-play' }) {
  const isApple = platform === 'app-store'
  const badge = (
    <>
      {isApple ? <AppleMark /> : <GooglePlayMark />}
      <span>
        <small>{isApple ? 'Download on the' : 'GET IT ON'}</small>
        <strong>{isApple ? 'App Store' : 'Google Play'}</strong>
      </span>
    </>
  )

  if (!href) {
    return (
      <div aria-label={`${isApple ? 'App Store' : 'Google Play'} link to be configured`} className="public-store-badge" role="img">
        {badge}
      </div>
    )
  }

  return (
    <a className="public-store-badge" href={href} rel="noreferrer" target="_blank">
      {badge}
    </a>
  )
}

function AppleMark() {
  return (
    <svg aria-hidden="true" className="public-store-icon" viewBox="0 0 24 24">
      <path d="M16.5 12.8c0-2.4 2-3.6 2.1-3.7a4.5 4.5 0 0 0-3.6-1.9c-1.5-.2-3 .9-3.8.9-.8 0-2.1-.9-3.4-.8a5 5 0 0 0-4.2 2.5c-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.5 1.3-.1 1.8-.8 3.4-.8s2.1.8 3.5.8c1.4 0 2.3-1.3 3.1-2.5a11 11 0 0 0 1.4-2.9 4.3 4.3 0 0 1-3-4.3ZM14 5.6A4.4 4.4 0 0 0 15 2.4a4.5 4.5 0 0 0-2.9 1.5 4.2 4.2 0 0 0-1 3.1A3.8 3.8 0 0 0 14 5.6Z" fill="currentColor" />
    </svg>
  )
}

function GooglePlayMark() {
  return (
    <svg aria-hidden="true" className="public-store-icon" viewBox="0 0 24 24">
      <path d="M3.3 2.6c-.4.4-.6 1-.6 1.8v15.2c0 .8.2 1.4.6 1.8l8.4-9.4z" fill="#34a853" />
      <path d="m14 14-2.3-2 2.3-2 5.8 3.3c.8.5.8 1.2 0 1.6l-2.1 1.2z" fill="#fbbc04" />
      <path d="m3.3 21.4 10.7-11.4 3.7 2.1z" fill="#4285f4" />
      <path d="m3.3 2.6 14.4 8.2-3.7 2.1z" fill="#ea4335" />
    </svg>
  )
}

export default Hero
