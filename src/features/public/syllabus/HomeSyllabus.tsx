import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Carousel } from '@/components/design-system/components'
import Stagger from '@/components/public/motion/Stagger'
import { drivingSyllabus, syllabusDrillCount } from '@/data/drivingSyllabus'
import SyllabusChapterCard from './SyllabusChapterCard'
import { site } from '@/content/site'

function HomeSyllabus() {
  return (
    <section aria-labelledby="home-syllabus-title" className="public-home-syllabus">
      <div className="public-container">
        <p className="public-eyebrow">
          {site.syllabus.eyebrow} · {drivingSyllabus.length} {site.syllabus.chapters} · {syllabusDrillCount} {site.syllabus.drills}
        </p>
        <h2 id="home-syllabus-title">{site.syllabus.title}</h2>
        <p className="public-home-syllabus-intro">{site.syllabus.description}</p>
        <div className="public-home-syllabus-links">
          <strong>{drivingSyllabus.length} {site.syllabus.chapters}</strong>
          <Link className="public-text-link" to="/syllabus">
            {site.syllabus.fullSyllabus} <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
        <Stagger className="home-syllabus-carousel-stagger" selector=".fg-horizontal-carousel-slide">
          <Carousel
            items={drivingSyllabus.map((chapter) => (
              <SyllabusChapterCard chapter={chapter} key={chapter.slug} />
            ))}
            label="Driving syllabus chapters"
            variant="horizontal"
          />
        </Stagger>
      </div>
    </section>
  )
}

export default HomeSyllabus
