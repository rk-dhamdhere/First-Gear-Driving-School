import { useState, type FormEvent } from 'react'
import { ArrowRight, Mail, MapPin, MessageCircle, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'

function ContactPage() {
  const [formMessage, setFormMessage] = useState('')
  const { contact } = publicSite

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormMessage(
      'Your enquiry has not been sent. Online enquiry storage is not connected yet; please contact FirstGear directly when contact details are available.',
    )
  }

  return (
    <section aria-labelledby="contact-title" className="public-contact-page">
      <div className="public-container">
        <header className="public-contact-heading">
          <p className="public-eyebrow">CONTACT · FIRSTGEAR PUNE</p>
          <h1 id="contact-title">Let&apos;s talk about your first drive.</h1>
          <p>Ask us about courses, lesson times, or where to begin. We&apos;ll help you find a clear next step.</p>
        </header>

        <div className="public-contact-layout">
          <div className="public-contact-details">
            <div className="public-contact-channel">
              <Phone aria-hidden="true" />
              <div>
                <h2>Call us</h2>
                {contact.phoneHref ? (
                  <a href={contact.phoneHref}>{contact.phoneDisplay}</a>
                ) : (
                  <p>{contact.phoneDisplay} · contact details to be confirmed</p>
                )}
              </div>
            </div>
            <div className="public-contact-channel">
              <MessageCircle aria-hidden="true" />
              <div>
                <h2>WhatsApp</h2>
                {contact.whatsappHref ? (
                  <a href={contact.whatsappHref} rel="noreferrer" target="_blank">Message FirstGear</a>
                ) : (
                  <p>WhatsApp contact details to be confirmed</p>
                )}
              </div>
            </div>
            <div className="public-contact-channel">
              <Mail aria-hidden="true" />
              <div>
                <h2>Contact form</h2>
                <p>Online enquiry storage is not connected yet.</p>
              </div>
            </div>

            <div aria-label="FirstGear Pune location map placeholder" className="public-contact-map" role="img">
              <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 720 360">
                <rect fill="#e5e9df" height="360" width="720" />
                <path d="M-25 90 170 140l175-118 174 111 237-84M-30 300 150 232l185 91 172-93 244 92" fill="none" stroke="#cad3c5" strokeWidth="34" />
                <path d="m-20 178 203 13 127-102 183 122 244-58M90 390l147-149 26-192m183 337-38-128 124-100" fill="none" stroke="#fff" strokeWidth="18" />
                <path d="m-20 178 203 13 127-102 183 122 244-58" fill="none" stroke="#ffdd00" strokeWidth="7" />
                <circle cx="357" cy="111" fill="#18181a" r="32" />
                <path d="M357 91a20 20 0 0 0-20 20c0 16 20 41 20 41s20-25 20-41a20 20 0 0 0-20-20zm0 28a8 8 0 1 1 0-16 8 8 0 0 1 0 16z" fill="#ffdd00" />
              </svg>
              <div className="public-contact-map-label">
                <MapPin aria-hidden="true" />
                <span>Pune · map placeholder</span>
              </div>
            </div>
            <p className="public-contact-map-note">Service areas and the training location will be added when confirmed.</p>
          </div>

          <form className="public-contact-form" onSubmit={handleSubmit}>
            <div>
              <p className="public-eyebrow">SEND A MESSAGE</p>
              <h2>How can we help?</h2>
              <p className="public-contact-form-note">
                This form is a preview and does not store or send your details yet.
              </p>
            </div>
            <label className="public-form-field">
              <span>Your name</span>
              <input autoComplete="name" name="name" required />
            </label>
            <label className="public-form-field">
              <span>Phone number</span>
              <input autoComplete="tel" name="phone" required type="tel" />
            </label>
            <label className="public-form-field">
              <span>Email <small>Optional</small></span>
              <input autoComplete="email" name="email" type="email" />
            </label>
            <label className="public-form-field">
              <span>What would you like to learn?</span>
              <select defaultValue="" name="course" required>
                <option disabled value="">Choose a course</option>
                {publicSite.courses.map((course) => (
                  <option key={course.slug} value={course.slug}>{course.title}</option>
                ))}
                <option value="not-sure">I&apos;m not sure yet</option>
              </select>
            </label>
            <label className="public-form-field">
              <span>Anything else we should know? <small>Optional</small></span>
              <textarea name="message" rows={4} />
            </label>
            <button className="fg-button fg-button-primary" type="submit">
              Send enquiry <ArrowRight aria-hidden="true" className="size-4" />
            </button>
            {formMessage && <p className="public-contact-form-message" role="alert">{formMessage}</p>}
            <p className="public-contact-privacy">
              For information about personal details, see our <Link to="/privacy">privacy policy</Link>.
            </p>
          </form>
        </div>
      </div>
    </section>
  )
}

export default ContactPage
