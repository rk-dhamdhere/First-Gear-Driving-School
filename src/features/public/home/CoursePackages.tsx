import { ArrowRight, Bike, CarFront } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card, Carousel } from '@/components/design-system/components'
import Stagger from '@/components/public/motion/Stagger'
import { site } from '@/content/site'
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
            {site.home.courses.viewCourse} <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </Card>
    )
  })

  const refresherCards = courses?.filter((course) => course.category === 'refresher').map((course) => {
    const VehicleIcon = getVehicleIcon(course.vehicle)

    return (
      <article
        className="public-refresher-card"
        key={course.slug}
      >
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
              {site.home.courses.viewCourse} <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </article>
    )
  })

  return (
    <section aria-labelledby="course-packages-title" className="public-course-showcase">
      <div className="public-container">
        <p className="public-eyebrow">{site.home.courses.eyebrow}</p>
        <h2 className="public-course-showcase-title" id="course-packages-title">
          {site.home.courses.title}
        </h2>

        <div className="public-package-group">
          <div className="public-package-group-heading">
            <div>
              <p className="public-eyebrow">{site.home.courses.beginnerEyebrow}</p>
              <h3>{site.home.courses.beginnerTitle}</h3>
            </div>
          </div>
          {fresherCards ? <Stagger className="home-course-carousel-stagger" selector=".fg-horizontal-carousel-slide">
            <Carousel
              items={fresherCards}
              label="Complete fresher courses"
              variant="horizontal"
            />
          </Stagger> : <CoursesStatus error={error} onRetry={refetch} />}
        </div>

        <div className="public-package-group public-refresher-group">
          <div className="public-package-group-heading">
            <div>
              <p className="public-eyebrow">{site.home.courses.refresherEyebrow}</p>
              <h3>{site.home.courses.refresherTitle}</h3>
              <p className="public-refresher-intro">{site.home.courses.refresherDescription}</p>
            </div>
            <Link className="public-text-link" to="/courses/refresher">
              View all refresher courses <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          {refresherCards && <Stagger className="public-refresher-grid" selector=".public-refresher-card">
            {refresherCards}
          </Stagger>}
        </div>

      </div>
    </section>
  )
}

export default CoursePackages
