import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Bike,
  CarFront,
  Check,
  CheckCircle2,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { courseCopy } from '@/config/coursePackages'
import { enrolmentPricing } from '@/config/enrolmentPricing'
import { site } from '@/content/site'
import { api } from '@/lib/api'
import { CoursesStatus } from '@/features/public/courses/CoursesStatus'
import { useCourses, type Course } from '@/features/public/courses/useCourses'
import '@/styles/enrol.css'

type CourseCategory = Course['category']
type VehicleSelection = 'bike' | 'car'
type LicenceStatus = 'No LL' | 'Applied' | 'Have LL'
type EnrolStep = 1 | 2 | 3
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

function formatCurrency(value: number) {
  return currency.format(value)
}

function StepProgress({ step }: { step: EnrolStep }) {
  const labels = site.enrol.stepLabels
  return (
    <ol aria-label={site.enrol.progressLabel} className="enrol-step-progress">
      {labels.map((label, index) => {
        const number = index + 1
        return (
          <li aria-current={number === step ? 'step' : undefined} className={number < step ? 'is-complete' : number === step ? 'is-active' : ''} key={label}>
            <span>{number < step ? <Check size={14} /> : number}</span><small>{label}</small>
          </li>
        )
      })}
    </ol>
  )
}

function EnrolPage() {
  const { data: allCourses, error: coursesError, refetch } = useCourses()
  const [params] = useSearchParams()
  // The course the visitor pressed Enrol on.
  const wanted = courseCopy.find((course) => course.slug === params.get('course')) ?? courseCopy[0]
  const [category, setCategory] = useState<CourseCategory>(wanted.category)
  const [vehicle, setVehicle] = useState<VehicleSelection>(wanted.vehicle)
  const [selectedCourseId, setSelectedCourseId] = useState(wanted.slug)
  const [step, setStep] = useState<EnrolStep>(1)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [licenceStatus, setLicenceStatus] = useState<LicenceStatus>('No LL')
  const [pickupLocation, setPickupLocation] = useState('')
  const [womanInstructor, setWomanInstructor] = useState(false)
  const [formError, setFormError] = useState('')
  const send = useMutation({
    mutationFn: () => api.sendEnquiry({
      full_name: name,
      phone: `+91${phone}`,
      email: email.trim() || null,
      vehicle_pref: vehicle === 'bike' ? 'SCOOTER' : 'CAR',
      wants_woman_instructor: womanInstructor,
      pickup_location: pickupLocation,
      has_learner_licence: licenceStatus === 'Have LL',
    }),
  })

  const coursesIn = (wanted: CourseCategory) => (allCourses ?? []).filter((course) => course.category === wanted)
  const courses = coursesIn(category)
  const matchingCourses = courses.filter((course) => course.vehicle === vehicle)
  const selectedCourse = matchingCourses.find((course) => course.slug === selectedCourseId) ?? matchingCourses[0]
  const schoolFee = selectedCourse ? selectedCourse.priceAmount : 0
  const gst = Math.round(schoolFee * enrolmentPricing.gstRatePercent / 100)
  const governmentFee = category === 'beginner' ? enrolmentPricing.governmentLicenceFee : 0
  const total = schoolFee + gst + governmentFee

  function chooseCategory(next: CourseCategory) {
    setCategory(next)
    const nextCourses = coursesIn(next)
    const preferred = nextCourses.find((course) => course.vehicle === vehicle)
    if (!preferred) {
      const firstCourse = nextCourses[0]
      if (!firstCourse) return
      setVehicle(firstCourse.vehicle)
      setSelectedCourseId(firstCourse.slug)
      return
    }
    setSelectedCourseId(preferred.slug)
  }

  function chooseVehicle(next: VehicleSelection) {
    setVehicle(next)
    const match = courses.find((course) => course.vehicle === next)
    if (match) setSelectedCourseId(match.slug)
  }

  function continueToDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    setStep(2)
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  function continueToReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (phone.replace(/\D/g, '').length !== 10) {
      setFormError(site.enrol.invalidPhone)
      return
    }
    setFormError('')
    setStep(3)
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  if (!allCourses) return <div className="enrol-page"><div className="enrol-container"><CoursesStatus error={coursesError} onRetry={refetch} /></div></div>

  const vehicleLabel = site.enrol.vehicleLabels[vehicle]
  const heading = send.isSuccess
    ? site.enrol.titles.requestReceived
    : step === 1
      ? site.enrol.titles.course
      : step === 2
        ? site.enrol.titles.details
        : site.enrol.titles.confirm
  const description = send.isSuccess
    ? site.enrol.descriptions.requestReceived
    : step === 1
      ? site.enrol.descriptions.course
      : step === 2
        ? site.enrol.descriptions.details
        : site.enrol.descriptions.confirm

  return (
    <div className="enrol-page" data-step={step}>
      <div className="enrol-container">
        <header className="enrol-heading">
          <h1>{heading}</h1>
          <p>{description}</p>
        </header>

        {send.isSuccess ? (
          <section aria-label={site.enrol.confirmationLabel} className="enrol-success-card">
            <span className="enrol-success-icon"><CheckCircle2 size={26} /></span>
            <h2>{site.enrol.thanks}, {name.split(' ')[0]}.</h2>
            <p>{selectedCourse?.name}: {site.enrol.requestWithTeam} {site.enrol.arrangeNextStep}</p>
            <div className="enrol-payment-note"><ShieldCheck size={17} /><span><strong>{site.enrol.payAtDesk}.</strong> {site.enrol.noOnlinePayment}</span></div>
            <Link className="enrol-button enrol-button--primary" to="/">{site.enrol.backHome}</Link>
          </section>
        ) : (
          <>
            <StepProgress step={step} />
            {step === 1 && (
              <>
                <div aria-label={site.enrol.categoryLabel} className="enrol-category-switch" role="group">
                  {site.enrol.categoryOptions.map((option) => (
                    <button aria-pressed={category === option.value} className={category === option.value ? 'is-active' : ''} key={option.value} onClick={() => chooseCategory(option.value)} type="button">
                      <strong>{option.label}</strong><span>{option.caption}</span>
                    </button>
                  ))}
                </div>
                <p className="enrol-helper">{site.enrol.categoryOptions.find((option) => option.value === category)?.helper}</p>
              </>
            )}

            <div className="enrol-layout">
              <section className="enrol-primary-card">
                {step === 1 && selectedCourse && (
                  <form onSubmit={continueToDetails}>
                    <fieldset className="enrol-fieldset">
                      <legend>{site.enrol.vehicleLegend}</legend>
                      <div aria-label={site.enrol.vehicleClassLabel} className="enrol-vehicle-switch" role="group">
                        {(['bike', 'car'] as const).map((choice) => {
                          const Icon = choice === 'bike' ? Bike : CarFront
                          const available = courses.some((course) => course.vehicle === choice)
                          return <button aria-pressed={vehicle === choice} className={vehicle === choice ? 'is-active' : ''} disabled={!available} key={choice} onClick={() => chooseVehicle(choice)} type="button"><Icon size={16} />{site.enrol.vehicleLabels[choice]}</button>
                        })}
                      </div>
                    </fieldset>
                    <fieldset className="enrol-fieldset">
                      <legend>{site.enrol.courseLegend}</legend>
                      <div className="enrol-course-options">
                        {matchingCourses.map((course) => {
                          const selected = course.slug === selectedCourse.slug
                          return (
                            <label className={`enrol-course-option${selected ? ' is-selected' : ''}`} key={course.slug}>
                              <input checked={selected} name="course" onChange={() => setSelectedCourseId(course.slug)} type="radio" value={course.slug} />
                              <span className="enrol-radio-dot" aria-hidden="true" />
                              <span className="enrol-course-copy">
                                <strong>{course.name}</strong>
                                <small>{course.detail}</small>
                              </span>
                              <strong className="enrol-course-price">{course.price}</strong>
                            </label>
                          )
                        })}
                      </div>
                    </fieldset>
                    <div className="enrol-card-actions"><button className="enrol-button enrol-button--primary" type="submit">{site.enrol.continue}</button></div>
                  </form>
                )}

                {step === 2 && (
                  <form className="enrol-details-form" onSubmit={continueToReview}>
                    <div className="enrol-selected-course"><span>{vehicle === 'bike' ? <Bike size={17} /> : <CarFront size={17} />}</span><div><small>{site.enrol.selectedCourse}</small><strong>{selectedCourse?.name} ({vehicleLabel})</strong></div></div>
                    <label className="enrol-form-field">{site.enrol.name}<input autoComplete="name" autoFocus maxLength={200} onChange={(event) => setName(event.target.value)} placeholder={site.enrol.fullName} required value={name} /></label>
                    <label className="enrol-form-field">{site.enrol.phone}<div className="enrol-phone-field"><span>+91</span><input autoComplete="tel-national" inputMode="numeric" maxLength={10} onChange={(event) => { setPhone(event.target.value.replace(/\D/g, '').slice(0, 10)); setFormError('') }} placeholder={site.enrol.phonePlaceholder} required value={phone} /></div></label>
                    <label className="enrol-form-field">{site.enrol.email}<input autoComplete="email" maxLength={320} onChange={(event) => setEmail(event.target.value)} placeholder={site.enrol.emailPlaceholder} type="email" value={email} /></label>
                    <label className="enrol-form-field">{site.enrol.llStatus}<select onChange={(event) => setLicenceStatus(event.target.value as LicenceStatus)} value={licenceStatus}>{site.enrol.licenceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                    <label className="enrol-form-field">{site.enrol.pickupLocation}<input autoComplete="address-level2" onChange={(event) => setPickupLocation(event.target.value)} placeholder={site.enrol.pickupPlaceholder} maxLength={500} required value={pickupLocation} /></label>
                    <label className="enrol-preference"><input checked={womanInstructor} onChange={(event) => setWomanInstructor(event.target.checked)} type="checkbox" /><span><UserRound size={16} /><span><strong>{site.enrol.womanPreference}</strong><small>{site.enrol.womanPreferenceNote}</small></span></span></label>
                    {formError && <p className="enrol-form-error" role="alert">{formError}</p>}
                    <div className="enrol-card-actions">
                      <button className="enrol-button enrol-button--back" onClick={() => setStep(1)} type="button"><ArrowLeft size={16} /> {site.enrol.back}</button>
                      <button className="enrol-button enrol-button--primary" type="submit">{site.enrol.requestReview}</button>
                    </div>
                  </form>
                )}

                {step === 3 && (
                  <div className="enrol-confirm-step">
                    <div className="enrol-step-intro"><span><CheckCircle2 size={18} /></span><div><h2>{site.enrol.reviewTitle}</h2><p>{site.enrol.reviewDescription}</p></div></div>
                    <dl className="enrol-review-list">
                      <div><dt>{site.enrol.reviewFields.name}</dt><dd>{name}</dd></div>
                      <div><dt>{site.enrol.reviewFields.phone}</dt><dd>+91 {phone}</dd></div>
                      {email && <div><dt>{site.enrol.reviewFields.email}</dt><dd>{email}</dd></div>}
                      <div><dt>{site.enrol.reviewFields.course}</dt><dd>{selectedCourse?.name} ({vehicleLabel})</dd></div>
                      <div><dt>{site.enrol.reviewFields.llStatus}</dt><dd>{licenceStatus}</dd></div>
                      <div><dt>{site.enrol.reviewFields.pickup}</dt><dd>{pickupLocation}</dd></div>
                      <div><dt>{site.enrol.reviewFields.instructor}</dt><dd>{womanInstructor ? site.enrol.reviewFields.womanInstructor : site.enrol.reviewFields.anyInstructor}</dd></div>
                    </dl>
                    <div className="enrol-payment-note"><ShieldCheck size={17} /><span><strong>{site.enrol.payAtDesk}.</strong> {site.enrol.paymentNote}</span></div>
                    {send.error && <p className="enrol-form-error" role="alert">{send.error.message}</p>}
                    <div className="enrol-card-actions">
                      <button className="enrol-button enrol-button--back" onClick={() => setStep(2)} type="button"><ArrowLeft size={16} /> {site.enrol.back}</button>
                      <button className="enrol-button enrol-button--primary" disabled={send.isPending} onClick={() => send.mutate()} type="button">{send.isPending ? site.enrol.sending : site.enrol.sendRequest}</button>
                    </div>
                  </div>
                )}
              </section>

              <aside aria-label={site.enrol.summaryAria} className="enrol-summary-card">
                <header className="enrol-summary-header">
                  <div><p>{site.enrol.summaryEyebrow}</p><h2>{selectedCourse?.name ?? site.enrol.courseLegend}</h2><small>{category === 'beginner' ? site.enrol.beginnerPackage : site.enrol.refresherPackage}</small></div>
                </header>
                <ul className="enrol-inclusion-list">
                  {selectedCourse?.inclusions.map((item) => <li key={item}><Check aria-hidden="true" size={16} /><p>{item}</p></li>)}
                </ul>
                <div className="enrol-summary-included-note"><Check size={15} /><span>{site.enrol.inclusionNote}</span></div>
                <div className="enrol-price-breakdown">
                  <div><span>{site.enrol.schoolFee}</span><strong>{formatCurrency(schoolFee)}</strong></div>
                  <div><span>{site.enrol.gst} ({enrolmentPricing.gstRatePercent}%)</span><strong>{formatCurrency(gst)}</strong></div>
                  {category === 'beginner' && <div><span>{site.enrol.governmentFee} <small>{site.enrol.governmentFeePayee}</small></span><strong>{governmentFee ? formatCurrency(governmentFee) : site.enrol.confirmAtRto}</strong></div>}
                  <div className="enrol-price-total"><span>{site.enrol.total}</span><strong>{formatCurrency(total)}{governmentFee === 0 && category === 'beginner' ? '*' : ''}</strong></div>
                  {category === 'beginner' && governmentFee === 0 && <small className="enrol-government-note">*{site.enrol.governmentNote}</small>}
                </div>
                {step === 1 ? (
                  <button className="enrol-button enrol-button--primary enrol-summary-continue" onClick={() => { setFormError(''); setStep(2) }} type="button">{site.enrol.continue}</button>
                ) : (
                  <p className="enrol-summary-footnote">{site.enrol.halfOnJoining}</p>
                )}
                <Link className="enrol-browse-link" to="/courses">{site.enrol.browseCourses}</Link>
              </aside>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default EnrolPage
