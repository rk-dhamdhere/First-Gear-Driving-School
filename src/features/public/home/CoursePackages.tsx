import { ArrowRight, Bike, CarFront } from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'
import { Card, Carousel, Ribbon } from '@/components/design-system/components'
import { CoursesStatus } from '@/features/public/courses/CoursesStatus'
import { useCourses } from '@/features/public/courses/useCourses'

function getVehicleIcon(vehicle: 'bike' | 'car') {
  return vehicle === 'bike' ? Bike : CarFront
}

function CoursePackages() {
  const { data: courses, error, refetch } = useCourses()
  const fresherCards = courses?.filter((course) => course.category === 'beginner').map((course) => {
    const VehicleIcon = getVehicleIcon(course.vehicle)

    return (
      <Card className="public-package-card" key={course.slug}>
        <div className="public-package-card-top">
          {publicSite.offer.enabled && (
            <span className="public-package-free-chip">{publicSite.offer.freeSessionLabel}</span>
          )}
          <span aria-hidden="true" className="public-package-vehicle">
            <VehicleIcon />
          </span>
        </div>
        <p className="public-package-detail">{course.detail}</p>
        <h4>{course.name}</h4>
        <p className="public-package-description">{course.description}</p>
        <div className="public-package-footer">
          <strong>{course.price}</strong>
          <Link className="fg-button fg-button-outline" to={`/courses/${course.slug}`}>
            Enrol <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </Card>
    )
  })

  const refresherCards = courses?.filter((course) => course.category === 'refresher').map((course, index) => {
    const VehicleIcon = getVehicleIcon(course.vehicle)

    return (
      <article
        className={`public-refresher-card${index % 2 === 1 ? ' is-dark' : ''}`}
        key={course.slug}
      >
        {publicSite.offer.enabled && (
          <Ribbon>{publicSite.offer.freeSessionLabel}</Ribbon>
        )}
        <div className="public-refresher-tile">
          <span className="public-refresher-kicker">REFRESHER · {course.vehicle.toUpperCase()}</span>
          <div className="public-refresher-duration">
            <span>{course.durationLabel.split(' ')[0]}</span>
            <small>hr</small>
          </div>
          <VehicleIcon aria-hidden="true" className="public-refresher-vehicle" />
        </div>
        <div className="public-refresher-info">
          <p className="public-package-detail">{course.detail}</p>
          <h4>{course.name}</h4>
          <p className="public-package-description">{course.description}</p>
          <div className="public-package-footer">
            <strong>{course.price}</strong>
            <Link className="fg-button fg-button-outline" to={`/courses/${course.slug}`}>
              Enrol <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </article>
    )
  })

  return (
    <section aria-labelledby="course-packages-title" className="public-course-showcase">
      <div className="public-container">
        <p className="public-eyebrow">COURSES · BUILT AROUND YOU</p>
        <h2 className="public-course-showcase-title" id="course-packages-title">
          Choose the confidence you need.
        </h2>

        <div className="public-package-group">
          <div className="public-package-group-heading">
            <div>
              <p className="public-eyebrow">COMPLETE FRESHER</p>
              <h3>Start with the fundamentals.</h3>
            </div>
          </div>
          {fresherCards ? <Carousel
            items={fresherCards}
            label="Complete fresher courses"
            variant="horizontal"
          /> : <CoursesStatus error={error} onRetry={refetch} />}
        </div>

        <div className="public-package-group public-refresher-group">
          <div className="public-package-group-heading">
            <div>
              <p className="public-eyebrow">REFRESHER COURSES</p>
              <h3>Licensed, but need a brush-up.</h3>
              <p className="public-refresher-intro">
                A focused hour of practice to help you feel settled behind the wheel again.
              </p>
            </div>
            <Link className="public-text-link" to="/courses/refresher">
              View all refresher courses <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <div className="public-refresher-grid">{refresherCards}</div>
        </div>

        {publicSite.offer.enabled && publicSite.offer.homeBanner.enabled && (
          <article className="public-offer-banner">
            <div aria-label="Illustration of a FirstGear driving lesson car" className="public-offer-art" role="img">
              <svg aria-hidden="true" className="public-offer-artwork" viewBox="0 0 520 320">
                <path d="M20 253h480" fill="none" stroke="#18181a" strokeDasharray="8 12" strokeWidth="4" />
                <path d="M70 274c55-80 95-93 162-115s117-53 180-106" fill="none" stroke="#fff" strokeDasharray="7 13" strokeLinecap="round" strokeWidth="9" />
                <path d="m96 186 20-40c6-12 16-19 31-22l72-14 50-54c9-10 20-15 35-15h91c20 0 34 8 46 23l44 55 54 16c18 5 27 16 28 34l2 28-17 16H107l-14-12z" fill="#fff" stroke="#18181a" strokeLinejoin="round" strokeWidth="7" />
                <path d="m235 110 44-48c6-6 13-9 22-9h42v58H235Zm119-58h12c13 0 23 5 32 15l37 43h-81V52Z" fill="#34363b" stroke="#18181a" strokeLinejoin="round" strokeWidth="6" />
                <circle cx="181" cy="204" r="36" fill="#18181a" />
                <circle cx="181" cy="204" r="17" fill="#f3f2ee" />
                <circle cx="422" cy="204" r="36" fill="#18181a" />
                <circle cx="422" cy="204" r="17" fill="#f3f2ee" />
                <path d="M106 173h-20m402-18 29 9" fill="none" stroke="#18181a" strokeLinecap="round" strokeWidth="7" />
              </svg>
            </div>
            <div className="public-offer-copy">
              <p className="public-eyebrow">{publicSite.offer.label} · {publicSite.offer.endLabel}</p>
              <h3>{publicSite.offer.message}</h3>
              <p>{publicSite.offer.homeBanner.description}</p>
              <div className="public-offer-actions">
                <Link className="fg-button fg-button-primary" to={publicSite.offer.href}>
                  {publicSite.offer.action} <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
                <Link className="fg-button fg-button-outline" to={publicSite.offer.homeBanner.secondaryHref}>
                  {publicSite.offer.homeBanner.secondaryAction}
                </Link>
              </div>
            </div>
          </article>
        )}
      </div>
    </section>
  )
}

export default CoursePackages
