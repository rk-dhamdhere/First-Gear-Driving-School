import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { drivingSyllabus, syllabusDrillCount } from '@/data/drivingSyllabus'
import SyllabusChapterCard from './SyllabusChapterCard'

function SyllabusPage() {
  const { slug } = useParams()
  const chapter = drivingSyllabus.find((item) => item.slug === slug)

  if (slug && !chapter) {
    return (
      <section aria-labelledby="syllabus-not-found-title" className="public-container public-syllabus-not-found">
        <p className="public-eyebrow">SYLLABUS · FIRSTGEAR</p>
        <h1 id="syllabus-not-found-title">Chapter not found.</h1>
        <Link className="fg-button fg-button-primary" to="/syllabus">
          View all chapters <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </section>
    )
  }

  if (chapter) {
    return (
      <section aria-labelledby="syllabus-chapter-title" className="public-syllabus-detail">
        <div className="public-container">
          <Link className="public-course-back" to="/syllabus">
            <ArrowLeft aria-hidden="true" className="size-4" /> Full syllabus
          </Link>
          <header className="public-syllabus-detail-header">
            <p className="public-eyebrow">CHAPTER {chapter.number} · {chapter.drills.length} DRILLS</p>
            <h1 id="syllabus-chapter-title">{chapter.title}</h1>
            <p>{chapter.description}</p>
          </header>
          <div className="public-syllabus-detail-content">
            <div className="public-syllabus-detail-tip">
              <span>{chapter.tip.label}</span>
              <p>{chapter.tip.rule}</p>
            </div>
            <section aria-labelledby="chapter-drills-title" className="public-syllabus-drills">
              <div>
                <p className="public-eyebrow">PRACTISE · REPEAT · BUILD THE HABIT</p>
                <h2 id="chapter-drills-title">Drills in this chapter</h2>
              </div>
              <ol>
                {chapter.drills.map((drill, index) => (
                  <li key={drill}>
                    <span>{String(index + 1).padStart(2, '0')}</span>
                    {drill}
                  </li>
                ))}
              </ol>
            </section>
          </div>
          <Link className="fg-button fg-button-primary public-syllabus-enrol" to="/courses">
            Find a course <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section aria-labelledby="syllabus-title" className="public-syllabus-page">
      <div className="public-container">
        <p className="public-eyebrow">
          SYLLABUS · {drivingSyllabus.length} CHAPTERS · {syllabusDrillCount} DRILLS
        </p>
        <h1 id="syllabus-title">More to driving than passing the test.</h1>
        <p className="public-syllabus-page-intro">
          Named skills, steady practice, and clear habits to support every part of your driving journey.
        </p>
        <div className="public-syllabus-grid">
          {drivingSyllabus.map((item) => (
            <SyllabusChapterCard chapter={item} key={item.slug} />
          ))}
        </div>
      </div>
    </section>
  )
}

export default SyllabusPage
