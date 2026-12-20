import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, Clock3, FileSignature, Gauge, ShieldCheck, X } from 'lucide-react'
import { api } from '@/lib/api'
import type { LearnerRecord } from '@/types/domain'

const stepLabels = ['Choose package', 'Check details', 'Confirmation']
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const licenceLabel = (hasLicence: boolean | null) => hasLicence === null ? 'Not recorded' : hasLicence ? 'Has one' : 'No licence yet'

export default function EnrolmentWizard({ learner, onCancel, onComplete }: {
  learner: LearnerRecord
  onCancel: () => void
  onComplete: (packageName: string) => void
}) {
  const [step, setStep] = useState(1)
  const [packageId, setPackageId] = useState('')
  const { data: packages = [], error: loadError, isPending } = useQuery({ queryKey: ['packages'], queryFn: api.getPackages })
  const selectedPackage = packages.find((course) => course.id === packageId)
  const enroll = useMutation({
    mutationFn: () => api.enroll(learner.id, packageId),
    onSuccess: () => onComplete(selectedPackage?.name ?? 'Course'),
  })
  const error = loadError ?? enroll.error

  return (
    <div className="learner-action-overlay enrolment-wizard-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section aria-labelledby="enrolment-wizard-title" aria-modal="true" className="enrolment-wizard" role="dialog">
        <header className="enrolment-wizard-header">
          <div><p className="role-eyebrow">Learner conversion</p><h2 id="enrolment-wizard-title">Convert to enrolled</h2></div>
          <button aria-label="Close conversion wizard" className="learners-icon-button" onClick={onCancel} type="button"><X size={19} /></button>
        </header>

        <ol aria-label="Enrolment steps" className="enrolment-wizard-steps">
          {stepLabels.map((label, index) => {
            const stepNumber = index + 1
            return <li className={stepNumber === step ? 'is-current' : stepNumber < step ? 'is-complete' : ''} key={label}><span>{stepNumber < step ? <Check size={13} /> : stepNumber}</span><small>{label}</small></li>
          })}
        </ol>

        <div className="enrolment-wizard-body">
          {error && <p className="enquiry-form-error" role="alert">{error.message}</p>}
          {step === 1 && (
            <section aria-labelledby="enrolment-package-heading">
              <div className="enrolment-step-heading"><span className="role-eyebrow">Step 1 of 3</span><h3 id="enrolment-package-heading">Choose a course package</h3><p>Confirm the learner’s package and lesson plan.</p></div>
              {isPending && <p role="status">Loading packages…</p>}
              <div className="enrolment-package-list">
                {packages.map((course) => (
                  <button
                    aria-pressed={packageId === course.id}
                    className={`enrolment-package-card${packageId === course.id ? ' is-selected' : ''}`}
                    key={course.id}
                    onClick={() => setPackageId(course.id)}
                    type="button"
                  >
                    <span className="enrolment-package-radio" />
                    <span className="enrolment-package-main"><strong>{course.name}</strong>
                      <span className="enrolment-package-facts">
                        <span><Gauge size={14} />{course.lessonQuota} {course.lessonQuota === 1 ? 'lesson' : 'lessons'}</span>
                        <span><Clock3 size={14} />{course.durationMinutes} min each</span>
                        <span><FileSignature size={14} />{course.simulatorQuota || 'No'} simulator {course.simulatorQuota === 1 ? 'session' : 'sessions'}</span>
                      </span>
                      {course.extraLessonRate !== null && <span className="enrolment-package-extra">Extra lesson: {currency.format(course.extraLessonRate)}</span>}
                    </span>
                    <strong className="enrolment-package-price">{currency.format(course.price)}</strong>
                  </button>
                ))}
              </div>
              <p className="enrolment-package-note"><ShieldCheck size={14} />Government licence fees are billed separately from school fees.</p>
            </section>
          )}

          {step === 2 && (
            <section aria-labelledby="enrolment-trial-heading">
              <div className="enrolment-step-heading"><span className="role-eyebrow">Step 2 of 3</span><h3 id="enrolment-trial-heading">Details carried over</h3><p>Nothing needs to be typed again. Check what is already on the learner record.</p></div>
              <div className="enrolment-carried-details">
                <ReadOnlyField label="Learner" value={learner.name} />
                <ReadOnlyField label="Phone" value={learner.phone} />
                <ReadOnlyField label="Pick-up area" value={learner.area} />
                <ReadOnlyField label="Learner licence" value={licenceLabel(learner.hasLicence)} />
                <ReadOnlyField label="Selected course" value={selectedPackage?.name ?? ''} />
              </div>
            </section>
          )}

          {step === 3 && (
            <section aria-labelledby="enrolment-confirmation-heading" className="enrolment-confirmation">
              <span className="enrolment-confirmation-icon"><Check size={25} /></span>
              <span className="role-eyebrow">Step 3 of 3</span>
              <h3 id="enrolment-confirmation-heading">Ready to enrol {learner.name.split(' ')[0]}</h3>
              <p>After this, the learner signs in with their phone to upload documents and sign. Use “Create login” on their record if they have none.</p>
              <div className="enrolment-confirmation-summary"><span>{selectedPackage?.name}</span><strong>{currency.format(selectedPackage?.price ?? 0)}</strong></div>
            </section>
          )}
        </div>

        <footer className="enrolment-wizard-footer">
          {step > 1 ? <button className="learners-secondary-button" onClick={() => setStep(step - 1)} type="button"><ArrowLeft size={15} />Back</button> : <button className="learners-secondary-button" onClick={onCancel} type="button">Cancel</button>}
          {step < 3
            ? <button className="learners-primary-button" disabled={!selectedPackage} onClick={() => setStep(step + 1)} type="button">Continue<ArrowRight size={15} /></button>
            : <button className="learners-primary-button" disabled={enroll.isPending} onClick={() => enroll.mutate()} type="button"><Check size={15} />Confirm enrolment</button>}
        </footer>
      </section>
    </div>
  )
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return <div className="enrolment-readonly-field"><span>{label}</span><strong>{value}</strong></div>
}
