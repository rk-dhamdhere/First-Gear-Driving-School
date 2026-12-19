import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Accordion } from '@/components/design-system/components'

const questions = [
  {
    question: 'Which courses can I ask about?',
    answer: 'FirstGear offers Two-Wheeler, Car Learner, Car + Licence, and Refresher course options. Visit Courses to compare the current packages.',
  },
  {
    question: 'I have never driven before. Can I start from the basics?',
    answer: 'Yes. The Car Learner and Two-Wheeler courses are intended for new learners, with training focused on the fundamentals and steady practice.',
  },
  {
    question: 'Can I learn if I already have a licence?',
    answer: 'Yes. Refresher training is for licensed drivers who would like to rebuild confidence or practise particular skills.',
  },
  {
    question: 'Where in Pune are lessons available?',
    answer: 'Training areas and pickup availability need to be confirmed with the FirstGear team before booking. Contact us with your area and preferred course.',
  },
  {
    question: 'How do I choose a lesson time?',
    answer: 'Available lesson times depend on the course and instructor schedule. Contact FirstGear to discuss a time that suits you.',
  },
  {
    question: 'What should I bring to my first lesson?',
    answer: 'The team can confirm any documents or equipment needed for your course when you get in touch, especially if you already hold a learner or driving licence.',
  },
  {
    question: 'How can I enrol?',
    answer: 'Start by choosing a course or contact us if you would like help deciding. The team can explain the next steps before you begin.',
  },
]

function FAQPage() {
  return (
    <section aria-labelledby="faq-title" className="public-faq-page">
      <div className="public-container">
        <header className="public-faq-heading">
          <p className="public-eyebrow">GOOD TO KNOW · FIRSTGEAR</p>
          <h1 id="faq-title">A few things you might be wondering.</h1>
          <p>Clear answers to help you feel ready for your next step.</p>
        </header>
        <div aria-label="Frequently asked questions" className="public-faq-list">
          {questions.map((item, index) => (
            <Accordion
              answer={item.answer}
              key={item.question}
              open={index === 0}
              question={item.question}
            />
          ))}
        </div>
        <div className="public-faq-contact">
          <div>
            <h2>Still have a question?</h2>
            <p>We&apos;re happy to help you find the right place to start.</p>
          </div>
          <Link className="public-text-link" to="/contact">
            Contact FirstGear <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}

export default FAQPage
