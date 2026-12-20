import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Accordion } from '@/components/design-system/components'
import { site } from '@/content/site'
import '@/styles/public-inner.css'

function FAQPage() {
  const copy = site.innerPages.faq

  return (
    <div className="inner-page inner-faq-page">
      <header className="inner-page-header">
        <p className="w1-eyebrow">FAQ</p>
        <h1>{copy.title}</h1>
        <p>{copy.description}</p>
      </header>
      <div className="inner-faq-groups">
        {copy.groups.map((group) => (
          <section aria-label={group.title} className="inner-faq-group" key={group.title}>
            <h2>{group.title}</h2>
            <div className="inner-faq-accordion-list">
              {group.questions.map((item, index) => (
                <Accordion
                  answer={item.answer}
                  key={item.question}
                  open={index === 0}
                  question={item.question}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
      <Link className="w1-button w1-button--primary" to="/contact">
        Contact FirstGear <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  )
}

export default FAQPage
