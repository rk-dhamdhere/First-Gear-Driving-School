import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { drivingSyllabus } from '@/data/drivingSyllabus'
import { site } from '@/content/site'
import '@/styles/public-inner.css'

function SyllabusPage() {
  const { slug } = useParams()
  const chapter = drivingSyllabus.find((item) => item.slug === slug)

  if (slug && !chapter) {
    return (
      <div className="inner-page inner-syllabus-page">
        <h1>{site.syllabus.chapterNotFound}</h1>
        <Link className="w1-button w1-button--primary" to="/syllabus">
          {site.syllabus.allChapters}
        </Link>
      </div>
    )
  }

  if (chapter) {
    return (
      <div className="inner-page inner-syllabus-page">
        <Link className="inner-back-link" to="/syllabus">
          <ArrowLeft aria-hidden="true" /> {site.syllabus.fullSyllabus}
        </Link>
        <header className="inner-page-header">
          <h1>{chapter.title}</h1>
          <p>{chapter.description}</p>
        </header>
        <section aria-labelledby="chapter-drills-title" className="inner-drill-section">
          <h2 id="chapter-drills-title">{site.syllabus.drillsTitle}</h2>
          <ol className="inner-drill-list">
            {chapter.drills.map((drill) => <li key={drill}>{drill}</li>)}
          </ol>
        </section>
        <Link className="w1-button w1-button--primary" to="/courses">
          {site.syllabus.findCourse}
        </Link>
      </div>
    )
  }

  return (
    <div className="inner-page inner-syllabus-page">
      <header className="inner-page-header">
        <h1>{site.innerPages.syllabus.title}</h1>
        <p>{site.innerPages.syllabus.description}</p>
      </header>
      <div className="inner-syllabus-table-wrap">
        <table className="inner-syllabus-table">
          <thead>
            <tr>
              <th scope="col" data-numeric="true">{site.innerPages.syllabus.number}</th>
              <th scope="col">{site.innerPages.syllabus.chapter}</th>
              <th scope="col" data-numeric="true">{site.innerPages.syllabus.drills}</th>
              <th scope="col">{site.innerPages.syllabus.rule}</th>
            </tr>
          </thead>
          <tbody>
            {drivingSyllabus.map((item) => (
              <tr key={item.slug}>
                <td data-numeric="true">{item.number}</td>
                <th scope="row">
                  <Link to={`/syllabus/${item.slug}`}>{item.title}</Link>
                </th>
                <td data-numeric="true">{item.drills.length}</td>
                <td>{item.tip.rule}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default SyllabusPage
