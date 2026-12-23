import type { FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { site } from '@/content/site'
import { api } from '@/lib/api'
import type { VehicleType } from '@/types/domain'
import '@/styles/public-inner.css'

function ContactPage() {
  const send = useMutation({
    mutationFn: (form: FormData) => api.sendEnquiry({
      full_name: String(form.get('name')),
      phone: `+91${String(form.get('phone'))}`,
      email: String(form.get('email')).trim() || null,
      vehicle_pref: form.get('vehicle') as VehicleType,
    }),
  })
  const copy = site.innerPages.contact

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    send.mutate(new FormData(event.currentTarget))
  }

  return (
    <div className="inner-page inner-contact-page">
      <header className="inner-page-header">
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
            <input autoComplete="name" maxLength={200} name="name" required />
          </label>
          <label className="inner-form-field">
            <span>{copy.phone}</span>
            <input autoComplete="tel-national" inputMode="numeric" name="phone" pattern="[0-9]{10}" required title={site.enrol.invalidPhone} type="tel" />
          </label>
          <label className="inner-form-field">
            <span>{copy.email}</span>
            <input autoComplete="email" maxLength={320} name="email" type="email" />
          </label>
          <label className="inner-form-field">
            <span>{copy.vehicle}</span>
            <select defaultValue="" name="vehicle" required>
              <option disabled value="">{copy.chooseVehicle}</option>
              <option value="SCOOTER">{copy.twoWheeler}</option>
              <option value="CAR">{copy.car}</option>
            </select>
          </label>
          <button className="w1-button w1-button--enrol w1-button--public" disabled={send.isPending || send.isSuccess} type="submit">
            {send.isPending ? copy.sending : copy.send}
          </button>
          {send.isSuccess && <p role="status">{copy.sent}</p>}
          {send.error && <p className="inner-contact-form__error" role="alert">{send.error.message}</p>}
        </form>
      </div>
    </div>
  )
}

export default ContactPage
