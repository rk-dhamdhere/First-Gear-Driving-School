import { useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  CalendarDays,
  CarFront,
  Check,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { coursePackages, type CourseCategory, type CoursePackage } from '@/config/coursePackages'
import { enrolmentPricing } from '@/config/enrolmentPricing'
import { site } from '@/content/site'
import { api } from '@/lib/api'
import type { MockInstructor, MockLesson, MockVehicle } from '@/mocks/types'
import '@/styles/enrol.css'

type VehicleSelection = 'bike' | 'car'
type LicenceStatus = 'No LL' | 'Applied' | 'Have LL'
type EnrolStep = 1 | 2 | 3 | 4
interface TrialSlot {
  date: string
  time: string
  instructor: MockInstructor
  vehicle: MockVehicle
}

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

function localDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDate(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

function formatTime(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`
}

function minutesOfDay(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function overlaps(startTime: string, duration: number, lesson: MockLesson) {
  const start = minutesOfDay(startTime)
  const otherStart = minutesOfDay(lesson.startTime)
  return start < otherStart + lesson.durationMinutes && otherStart < start + duration
}

function buildTrialSlots(
  vehicle: VehicleSelection,
  womenOnly: boolean,
  lessons: MockLesson[],
  instructors: MockInstructor[],
  vehicles: MockVehicle[],
): TrialSlot[] {
  const vehicleType = vehicle === 'bike' ? 'SCOOTER' : 'CAR'
  const slots: TrialSlot[] = []
  const today = new Date()
  today.setHours(12, 0, 0, 0)
  const times = ['09:00', '11:00', '14:00', '16:00']

  for (let offset = 1; offset <= 10 && slots.length < 8; offset += 1) {
    const date = new Date(today)
    date.setDate(today.getDate() + offset)
    const dateValue = localDate(date)
    for (const time of times) {
      const conflicts = lessons.filter((lesson) =>
        lesson.date === dateValue
        && lesson.status !== 'CANCELLED'
        && lesson.status !== 'NO_SHOW'
        && overlaps(time, 60, lesson),
      )
      const instructor = instructors.find((item) =>
        (!womenOnly || item.gender === 'WOMAN')
        && !conflicts.some((lesson) => lesson.instructorId === item.id),
      )
      const car = vehicles.find((item) =>
        item.type === vehicleType
        && item.status !== 'MAINTENANCE'
        && !conflicts.some((lesson) => lesson.vehicleId === item.id),
      )
      if (instructor && car) slots.push({ date: dateValue, time, instructor, vehicle: car })
      if (slots.length === 8) break
    }
  }
  return slots
}

function packagePrice(course: CoursePackage) {
  return course.priceAmount
}

function formatCurrency(value: number) {
  return currency.format(value)
}

function packageDescription(course: CoursePackage) {
  const packageFacts = site.innerPages.courseDetail.packages.find((item) => item.slug === course.slug)
  return packageFacts?.included ?? (course.inclusions.length ? course.inclusions : [course.detail, course.subtitle])
}

function courseOptionDescription(course: CoursePackage) {
  return course.slug === 'car-licence'
    ? packageDescription(course).slice(-3, -1).join(' · ')
    : course.detail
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
  const queryClient = useQueryClient()
  const [category, setCategory] = useState<CourseCategory>('beginner')
  const [vehicle, setVehicle] = useState<VehicleSelection>('bike')
  const [selectedCourseId, setSelectedCourseId] = useState('two-wheeler')
  const [step, setStep] = useState<EnrolStep>(1)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [licenceStatus, setLicenceStatus] = useState<LicenceStatus>('No LL')
  const [pickupTime, setPickupTime] = useState('Flexible')
  const [pickupLocation, setPickupLocation] = useState('')
  const [womanInstructor, setWomanInstructor] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState<TrialSlot | null>(null)
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [createdLearner, setCreatedLearner] = useState<{ id: string; status: string } | null>(null)

  const slotData = useQuery({
    queryKey: ['public-enrol-trial-slots'],
    queryFn: async () => {
      const [lessons, instructors, vehicles] = await Promise.all([
        api.getCurrentWeekLessons(),
        api.getInstructors(),
        api.getVehicles(),
      ])
      return { lessons, instructors, vehicles }
    },
    enabled: step === 3,
  })

  const courses = category === 'beginner' ? coursePackages.fresher : coursePackages.refresher
  const matchingCourses = courses.filter((course) => course.vehicle === vehicle)
  const selectedCourse = matchingCourses.find((course) => course.slug === selectedCourseId) ?? matchingCourses[0]
  const trialSlots = useMemo(() => slotData.data
    ? buildTrialSlots(vehicle, womanInstructor, slotData.data.lessons, slotData.data.instructors, slotData.data.vehicles)
    : [], [slotData.data, vehicle, womanInstructor])
  const schoolFee = selectedCourse ? packagePrice(selectedCourse) : 0
  const gst = Math.round(schoolFee * enrolmentPricing.gstRatePercent / 100)
  const governmentFee = category === 'beginner' ? enrolmentPricing.governmentLicenceFee : 0
  const total = schoolFee + gst + governmentFee

  function chooseCategory(next: CourseCategory) {
    setCategory(next)
    const nextCourses = next === 'beginner' ? coursePackages.fresher : coursePackages.refresher
    const preferred = nextCourses.find((course) => course.vehicle === vehicle)
    if (!preferred) {
      const firstCourse = nextCourses[0]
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

  function continueToTrial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (phone.replace(/\D/g, '').length !== 10) {
      setFormError(site.enrol.invalidPhone)
      return
    }
    setFormError('')
    setStep(3)
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  async function submitEnrolment() {
    if (!selectedCourse) return
    setIsSubmitting(true)
    setFormError('')
    try {
      const learner = await api.createLearner({
        name,
        phone,
        area: pickupLocation,
        packageId: selectedCourse.slug,
        licenceStatus,
        pickupTime,
        pickupLocation,
        womanInstructor,
        trialDate: selectedSlot?.date,
        trialTime: selectedSlot?.time,
      })
      setCreatedLearner({ id: learner.id, status: learner.status })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['officer-learners'] }),
        queryClient.invalidateQueries({ queryKey: ['officer-calendar'] }),
      ])
    } catch (error) {
      setFormError(error instanceof Error ? error.message : site.enrol.requestError)
    } finally {
      setIsSubmitting(false)
    }
  }

  const vehicleLabel = site.enrol.vehicleLabels[vehicle]
  const heading = createdLearner
    ? site.enrol.titles.requestReceived
    : step === 1
      ? site.enrol.titles.course
      : step === 2
        ? site.enrol.titles.details
        : step === 3
          ? site.enrol.titles.trial
          : site.enrol.titles.confirm
  const description = createdLearner
    ? site.enrol.descriptions.requestReceived
    : step === 1
      ? site.enrol.descriptions.course
      : step === 2
        ? site.enrol.descriptions.details
        : step === 3
          ? site.enrol.descriptions.trial
          : site.enrol.descriptions.confirm

  return (
    <div className="enrol-page" data-step={step}>
      <div className="enrol-container">
        <header className="enrol-heading">
          <p className="enrol-eyebrow">{site.enrol.eyebrow}</p>
          <h1>{heading}</h1>
          <p>{description}</p>
        </header>

        {createdLearner ? (
          <section aria-label={site.enrol.confirmationLabel} className="enrol-success-card">
            <span className="enrol-success-icon"><CheckCircle2 size={26} /></span>
            <p className="enrol-eyebrow">{site.enrol.successEyebrow}</p>
            <h2>{site.enrol.thanks}, {name.split(' ')[0]}.</h2>
            <p>{selectedCourse?.name}: {site.enrol.requestWithTeam} {createdLearner.status === 'TRIAL' ? `${site.enrol.trialRequest} for ${formatDate(selectedSlot!.date)} at ${formatTime(selectedSlot!.time)}.` : site.enrol.arrangeNextStep}</p>
            <div className="enrol-payment-note"><ShieldCheck size={17} /><span><strong>{site.enrol.payAtDesk}</strong> · {site.enrol.noOnlinePayment}</span></div>
            <Link className="enrol-button enrol-button--primary" to="/">{site.enrol.backHome} <ArrowRight size={17} /></Link>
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
                                <small>{courseOptionDescription(course)}</small>
                              </span>
                              <strong className="enrol-course-price">{course.price}</strong>
                            </label>
                          )
                        })}
                      </div>
                    </fieldset>
                    <div className="enrol-card-actions"><button className="enrol-button enrol-button--primary" type="submit">{site.enrol.continue} <ArrowRight size={17} /></button></div>
                  </form>
                )}

                {step === 2 && (
                  <form className="enrol-details-form" onSubmit={continueToTrial}>
                    <div className="enrol-selected-course"><span>{vehicle === 'bike' ? <Bike size={17} /> : <CarFront size={17} />}</span><div><small>{site.enrol.selectedCourse}</small><strong>{selectedCourse?.name} · {vehicleLabel}</strong></div></div>
                    <label className="enrol-form-field">{site.enrol.name}<input autoComplete="name" autoFocus onChange={(event) => setName(event.target.value)} placeholder={site.enrol.fullName} required value={name} /></label>
                    <label className="enrol-form-field">{site.enrol.phone}<div className="enrol-phone-field"><span>+91</span><input autoComplete="tel-national" inputMode="numeric" maxLength={10} onChange={(event) => { setPhone(event.target.value.replace(/\D/g, '').slice(0, 10)); setFormError('') }} placeholder={site.enrol.phonePlaceholder} required value={phone} /></div></label>
                    <label className="enrol-form-field">{site.enrol.llStatus}<select onChange={(event) => setLicenceStatus(event.target.value as LicenceStatus)} value={licenceStatus}>{site.enrol.licenceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                    <div className="enrol-form-grid">
                    <label className="enrol-form-field">{site.enrol.pickupTime}<select onChange={(event) => setPickupTime(event.target.value)} value={pickupTime}>{site.enrol.timeOptions.map((time) => <option key={time}>{time}</option>)}</select></label>
                    <label className="enrol-form-field">{site.enrol.pickupLocation}<input autoComplete="address-level2" onChange={(event) => setPickupLocation(event.target.value)} placeholder={site.enrol.pickupPlaceholder} required value={pickupLocation} /></label>
                    </div>
                    <label className="enrol-preference"><input checked={womanInstructor} onChange={(event) => setWomanInstructor(event.target.checked)} type="checkbox" /><span><UserRound size={16} /><span><strong>{site.enrol.womanPreference}</strong><small>{site.enrol.womanPreferenceNote}</small></span></span></label>
                    {formError && <p className="enrol-form-error" role="alert">{formError}</p>}
                    <div className="enrol-card-actions">
                      <button className="enrol-button enrol-button--back" onClick={() => setStep(1)} type="button"><ArrowLeft size={16} /> {site.enrol.back}</button>
                      <button className="enrol-button enrol-button--primary" type="submit">{site.enrol.chooseTrial} <ArrowRight size={17} /></button>
                    </div>
                  </form>
                )}

                {step === 3 && (
                  <div className="enrol-trial-step">
                    <div className="enrol-step-intro"><span><CalendarDays size={18} /></span><div><h2>{site.enrol.optionalTrial}</h2><p>{site.enrol.optionalTrialDescription}</p></div></div>
                    {slotData.isPending && <p className="enrol-slot-state">{site.enrol.loadingSlots}</p>}
                    {slotData.isError && <p className="enrol-form-error" role="alert">{site.enrol.slotsError}</p>}
                    {!slotData.isPending && !slotData.isError && trialSlots.length > 0 && (
                      <div aria-label={site.enrol.availableTrialSlotsLabel} className="enrol-trial-slots">
                        {trialSlots.map((slot) => {
                          const isSelected = selectedSlot?.date === slot.date && selectedSlot.time === slot.time
                          return <button aria-pressed={isSelected} className={`enrol-trial-slot${isSelected ? ' is-selected' : ''}`} key={`${slot.date}-${slot.time}`} onClick={() => setSelectedSlot(isSelected ? null : slot)} type="button">
                            <span className="enrol-slot-status"><i />{site.enrol.available}</span>
                            <strong>{formatDate(slot.date)} · {formatTime(slot.time)}</strong>
                            <small>{slot.instructor.name} · {slot.vehicle.model}</small>
                          </button>
                        })}
                      </div>
                    )}
                    {!slotData.isPending && !slotData.isError && !trialSlots.length && <p className="enrol-slot-state">{site.enrol.noSlots}</p>}
                    <div className="enrol-card-actions">
                      <button className="enrol-button enrol-button--back" onClick={() => setStep(2)} type="button"><ArrowLeft size={16} /> {site.enrol.back}</button>
                      <button className="enrol-button enrol-button--primary" onClick={() => { setFormError(''); setStep(4) }} type="button">{selectedSlot ? site.enrol.requestReview : site.enrol.skip} <ArrowRight size={17} /></button>
                    </div>
                  </div>
                )}

                {step === 4 && (
                  <div className="enrol-confirm-step">
                    <div className="enrol-step-intro"><span><CheckCircle2 size={18} /></span><div><h2>{site.enrol.reviewTitle}</h2><p>{site.enrol.reviewDescription}</p></div></div>
                    <dl className="enrol-review-list">
                      <div><dt>{site.enrol.reviewFields.name}</dt><dd>{name}</dd></div>
                      <div><dt>{site.enrol.reviewFields.phone}</dt><dd>+91 {phone}</dd></div>
                      <div><dt>{site.enrol.reviewFields.course}</dt><dd>{selectedCourse?.name} · {vehicleLabel}</dd></div>
                      <div><dt>{site.enrol.reviewFields.llStatus}</dt><dd>{licenceStatus}</dd></div>
                      <div><dt>{site.enrol.reviewFields.pickup}</dt><dd>{pickupLocation} · {pickupTime}</dd></div>
                      <div><dt>{site.enrol.reviewFields.instructor}</dt><dd>{womanInstructor ? site.enrol.reviewFields.womanInstructor : site.enrol.reviewFields.anyInstructor}</dd></div>
                      <div><dt>{site.enrol.reviewFields.trial}</dt><dd>{selectedSlot ? `${formatDate(selectedSlot.date)} · ${formatTime(selectedSlot.time)}` : site.enrol.reviewFields.noTrial}</dd></div>
                    </dl>
                    <div className="enrol-payment-note"><ShieldCheck size={17} /><span><strong>{site.enrol.payAtDesk}</strong> · {site.enrol.paymentNote}</span></div>
                    {formError && <p className="enrol-form-error" role="alert">{formError}</p>}
                    <div className="enrol-card-actions">
                      <button className="enrol-button enrol-button--back" onClick={() => setStep(3)} type="button"><ArrowLeft size={16} /> {site.enrol.back}</button>
                      <button className="enrol-button enrol-button--primary" disabled={isSubmitting} onClick={() => { void submitEnrolment() }} type="button">{isSubmitting ? site.enrol.sending : site.enrol.sendRequest} <ArrowRight size={17} /></button>
                    </div>
                  </div>
                )}
              </section>

              <aside aria-label={site.enrol.summaryAria} className="enrol-summary-card">
                <header className="enrol-summary-header">
                  <div><p>{site.enrol.summaryEyebrow}</p><h2>{selectedCourse?.name ?? site.enrol.courseLegend}</h2><small>{category === 'beginner' ? site.enrol.beginnerPackage : site.enrol.refresherPackage}</small></div>
                </header>
                <ol className="enrol-inclusion-list">
                  {packageDescription(selectedCourse).map((item, index) => <li key={`${selectedCourse?.slug}-${item}`}><span>{index + 1}</span><p>{item}</p></li>)}
                </ol>
                <div className="enrol-summary-included-note"><Check size={15} /><span>{site.enrol.inclusionNote}</span></div>
                <div className="enrol-price-breakdown">
                  <div><span>{site.enrol.schoolFee}</span><strong>{formatCurrency(schoolFee)}</strong></div>
                  <div><span>{site.enrol.gst} ({enrolmentPricing.gstRatePercent}%)</span><strong>{formatCurrency(gst)}</strong></div>
                  {category === 'beginner' && <div><span>{site.enrol.governmentFee} <small>{site.enrol.governmentFeePayee}</small></span><strong>{governmentFee ? formatCurrency(governmentFee) : site.enrol.confirmAtRto}</strong></div>}
                  <div className="enrol-price-total"><span>{site.enrol.total}</span><strong>{formatCurrency(total)}{governmentFee === 0 && category === 'beginner' ? '*' : ''}</strong></div>
                  {category === 'beginner' && governmentFee === 0 && <small className="enrol-government-note">*{site.enrol.governmentNote}</small>}
                </div>
                {step !== 1 && selectedSlot && <span className="enrol-selected-slot"><Clock3 size={14} /> {site.enrol.trialLabel} · {formatDate(selectedSlot.date)} at {formatTime(selectedSlot.time)}</span>}
                {step === 1 ? (
                  <button className="enrol-button enrol-button--primary enrol-summary-continue" onClick={() => { setFormError(''); setStep(2) }} type="button">{site.enrol.continue} <ArrowRight size={17} /></button>
                ) : (
                  <p className="enrol-summary-footnote">{site.enrol.halfOnJoining}</p>
                )}
                <Link className="enrol-browse-link" to="/courses">{site.enrol.browseCourses} <ArrowRight size={14} /></Link>
              </aside>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default EnrolPage
