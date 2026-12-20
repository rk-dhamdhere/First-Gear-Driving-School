import { useState, type FormEvent } from 'react'
import { site } from '@/content/site'
import '@/styles/public-inner.css'

function ContactPage() {
  const [formMessage, setFormMessage] = useState('')
  const copy = site.innerPages.contact

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormMessage(copy.submitError)
  }

  return (
    <div className="inner-page inner-contact-page">
      <header className="inner-page-header">
        <p className="w1-eyebrow">Contact · Pune</p>
        <h1>{copy.title}</h1>
        <p>{copy.description}</p>
      </header>

      <div className="inner-contact-layout">
        <dl className="inner-contact-info">
          {copy.info.map((item) => (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>

        <form className="inner-contact-form" onSubmit={handleSubmit}>
          <h2>{copy.formTitle}</h2>
          <p className="inner-contact-form__note">{copy.formNote}</p>
          <label className="inner-form-field">
            <span>{copy.name}</span>
            <input autoComplete="name" name="name" required />
          </label>
          <label className="inner-form-field">
            <span>{copy.phone}</span>
            <input autoComplete="tel" name="phone" required type="tel" />
          </label>
          <label className="inner-form-field">
            <span>{copy.vehicle}</span>
            <select defaultValue="" name="course" required>
              <option disabled value="">{copy.chooseVehicle}</option>
              <option value="bike">{copy.twoWheeler}</option>
              <option value="car">{copy.car}</option>
            </select>
          </label>
          <label className="inner-form-field">
            <span>{copy.message}</span>
            <textarea name="message" rows={4} />
          </label>
          <button className="w1-button w1-button--enrol w1-button--public" type="submit">
            {copy.send}
          </button>
          {formMessage && <p className="inner-contact-form__error" role="alert">{formMessage}</p>}
        </form>
      </div>
    </div>
  )
}

export default ContactPage
