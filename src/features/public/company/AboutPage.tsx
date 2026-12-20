import { site } from '@/content/site'
import '@/styles/public-inner.css'

function AboutPage() {
  const copy = site.innerPages.about

  return (
    <div className="inner-page inner-about-page">
      <header className="inner-page-header">
        <p className="w1-eyebrow">{site.about.eyebrow}</p>
        <h1>{copy.title}</h1>
        <p>{copy.description}</p>
      </header>

      <div className="inner-about-sections">
        {copy.sections.map((section) => (
          <section className="inner-about-row" key={section.label}>
            <div className="inner-about-row__label">
              <h2>{section.label}</h2>
            </div>
            <div className="inner-about-row__copy">
              <p>{section.text}</p>
            </div>
          </section>
        ))}
      </div>

      <p className="inner-page-note">{copy.photoNote}</p>
    </div>
  )
}

export default AboutPage
