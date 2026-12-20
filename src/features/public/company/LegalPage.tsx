import { site } from '@/content/site'
import '@/styles/public-inner.css'

export default function LegalPage({ page }: { page: keyof typeof site.legal }) {
  const copy = site.legal[page]

  return (
    <div className="inner-page">
      <header className="inner-page-header">
        <h1>{copy.title}</h1>
        <p>{copy.description}</p>
      </header>
      <div className="inner-about-sections">
        {copy.sections.map((section) => (
          <section className="inner-about-row" key={section.title}>
            <h2>{section.title}</h2>
            <div className="inner-about-row__copy"><p>{section.text}</p></div>
          </section>
        ))}
      </div>
    </div>
  )
}
