import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Carousel } from '@/components/design-system/components'
import { drivingSyllabus, syllabusDrillCount } from '@/data/drivingSyllabus'
import SyllabusChapterCard from './SyllabusChapterCard'

function HomeSyllabus() {
  return (
    <section aria-labelledby="home-syllabus-title" className="public-home-syllabus">
      <div className="public-container">
        <p className="public-eyebrow">
          SYLLABUS · {drivingSyllabus.length} CHAPTERS · {syllabusDrillCount} DRILLS
        </p>
        <h2 id="home-syllabus-title">More to driving than passing the test.</h2>
        <p className="public-home-syllabus-intro">
          Learn the habits behind confident driving, one clear chapter at a time.
        </p>
        <div className="public-home-syllabus-links">
          <strong>{drivingSyllabus.length} chapters, in the order you learn them</strong>
          <Link className="public-text-link" to="/syllabus">
            Full syllabus <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
        <Carousel
          items={drivingSyllabus.map((chapter) => (
            <SyllabusChapterCard chapter={chapter} key={chapter.slug} />
          ))}
          label="Driving syllabus chapters"
          variant="horizontal"
        />
      </div>
    </section>
  )
}

export default HomeSyllabus
