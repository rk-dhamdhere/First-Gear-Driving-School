import { useState } from 'react'
import { toDataURL } from 'qrcode'
import { ArrowLeft, ArrowRight, Check, Clock3, FileSignature, Gauge, Send, ShieldCheck, X } from 'lucide-react'
import { coursePackages } from '@/config/coursePackages'
import { site } from '@/content/site'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import type { MockLesson } from '@/mocks/types'

const packages = [...coursePackages.fresher, ...coursePackages.refresher]
const stepLabels = ['Choose package', 'Trial details', 'Upload & sign', 'Confirmation']

interface EnrolmentWizardProps {
  learner: {
    id: string
    name: string
    phone: string
    area: string
    packageId: string
    licenceStatus: string
    lessons: MockLesson[]
  }
  onCancel: () => void
  onComplete: (packageId: string, packageName: string) => void
}

function extraLessonRate(vehicle: 'bike' | 'car') {
  return vehicle === 'bike'
    ? site.innerPages.courseDetail.extraScooterLessonRate
    : `${site.innerPages.courseDetail.extraLessonRate} per extra car lesson`
}

function createUploadUrl(learnerId: string) {
  const token = crypto.randomUUID()
  const url = new URL('/upload-documents', window.location.origin)
  url.searchParams.set('token', token)
  url.searchParams.set('learner', learnerId)
  url.searchParams.set('expires', String(Date.now() + 24 * 60 * 60 * 1000))
  return url.toString()
}

export default function EnrolmentWizard({ learner, onCancel, onComplete }: EnrolmentWizardProps) {
  const [step, setStep] = useState(1)
  const [packageId, setPackageId] = useState(learner.packageId)
  const [uploadUrl, setUploadUrl] = useState('')
  const [qrCode, setQrCode] = useState('')
  const [qrError, setQrError] = useState('')

  const selectedPackage = packages.find((course) => course.slug === packageId) ?? packages[0]
  const latestTrial = [...learner.lessons].sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`))[0]

  function generateQr(url: string) {
    setQrError('')
    void toDataURL(url, { width: 220, margin: 1, errorCorrectionLevel: 'M' })
      .then(setQrCode)
      .catch((error: unknown) => {
        setQrError(error instanceof Error ? `Could not create the QR code: ${error.message}` : 'Could not create the QR code.')
      })
  }

  function continueWizard() {
    if (step === 2) {
      const url = createUploadUrl(learner.id)
      setUploadUrl(url)
      setQrCode('')
      generateQr(url)
    }
    setStep((current) => Math.min(current + 1, stepLabels.length))
  }

  function goBack() {
    setStep((current) => Math.max(current - 1, 1))
  }

  const shareMessage = `Please upload your documents and complete your FirstGear e-signature using this one-time link: ${uploadUrl}`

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
          {step === 1 && (
            <section aria-labelledby="enrolment-package-heading">
              <div className="enrolment-step-heading"><span className="role-eyebrow">Step 1 of 4</span><h3 id="enrolment-package-heading">Choose a course package</h3><p>Confirm the learner’s package and lesson plan.</p></div>
              <div className="enrolment-package-list">
                {packages.map((course) => {
                  const courseRow = site.innerPages.courses.rows.find((row) => row.slug === course.slug)
                  return (
                  <button
                    aria-pressed={packageId === course.slug}
                    className={`enrolment-package-card${packageId === course.slug ? ' is-selected' : ''}`}
                    key={course.slug}
                    onClick={() => setPackageId(course.slug)}
                    type="button"
                  >
                    <span className="enrolment-package-radio" />
                    <span className="enrolment-package-main"><strong>{course.name}</strong>
                      <span className="enrolment-package-facts">
                        <span><Gauge size={14} />{courseRow?.lessons}</span>
                        <span><Clock3 size={14} />{courseRow?.duration ?? course.durationLabel}</span>
                        <span><FileSignature size={14} />{course.simulatorSessions ? `${course.simulatorSessions} simulator sessions` : 'No simulator sessions'}</span>
                      </span>
                      <span className="enrolment-package-extra">Extra lesson rate: {extraLessonRate(course.vehicle)}</span>
                    </span>
                    <strong className="enrolment-package-price">{course.price}</strong>
                  </button>
                  )
                })}
              </div>
              <p className="enrolment-package-note"><ShieldCheck size={14} />Government licence fees are billed separately from school fees.</p>
            </section>
          )}

          {step === 2 && (
            <section aria-labelledby="enrolment-trial-heading">
              <div className="enrolment-step-heading"><span className="role-eyebrow">Step 2 of 4</span><h3 id="enrolment-trial-heading">Trial details carried over</h3><p>Review the read-only information already on the learner record.</p></div>
              <div className="enrolment-carried-details">
                <ReadOnlyField label="Learner" value={learner.name} />
                <ReadOnlyField label="Phone" value={learner.phone} />
                <ReadOnlyField label="Pick-up area" value={learner.area} />
                <ReadOnlyField label="Learner licence" value={learner.licenceStatus} />
                <ReadOnlyField label="Selected course" value={selectedPackage.name} />
                <div className="enrolment-readonly-field"><span>Trial lesson</span><strong>{latestTrial ? `${latestTrial.date} · ${latestTrial.startTime}` : 'No trial lesson recorded'}</strong>{latestTrial && <LessonStatusBadge status={latestTrial.status} compact />}</div>
              </div>
              <p className="enrolment-readonly-note">These details will be attached to the enrolment agreement. Update them on the learner profile if anything needs correcting.</p>
            </section>
          )}

          {step === 3 && (
            <section aria-labelledby="enrolment-link-heading">
              <div className="enrolment-step-heading"><span className="role-eyebrow">Step 3 of 4</span><h3 id="enrolment-link-heading">One-time upload & e-signature</h3><p>Send the learner a mobile link to upload documents and sign the enrolment agreement.</p></div>
              <div className="enrolment-link-panel">
                <div className="enrolment-qr-wrap">
                  {qrCode ? <img alt="QR code for the one-time upload and e-signature link" height="176" src={qrCode} width="176" /> : qrError ? <div className="enrolment-qr-error" role="alert">{qrError}<button onClick={() => generateQr(uploadUrl)} type="button">Retry QR generation</button></div> : <div aria-label="Generating QR code" className="enrolment-qr-loading" role="status">Creating QR…</div>}
                </div>
                <div className="enrolment-link-copy">
                  <span className="enrolment-link-chip"><span />One-time link · 24 hour expiry</span>
                  <strong>Upload documents and sign on mobile</strong>
                  <p>The QR and WhatsApp message open the same unique upload link for {learner.name}.</p>
                  <code>{uploadUrl || 'Preparing one-time link…'}</code>
                  <a className="enrolment-whatsapp-button" href={`https://wa.me/?text=${encodeURIComponent(shareMessage)}`} rel="noreferrer" target="_blank"><Send aria-hidden="true" size={15} />Send via WhatsApp</a>
                </div>
              </div>
            </section>
          )}

          {step === 4 && (
            <section aria-labelledby="enrolment-confirmation-heading" className="enrolment-confirmation">
              <span className="enrolment-confirmation-icon"><Check size={25} /></span>
              <span className="role-eyebrow">Step 4 of 4</span>
              <h3 id="enrolment-confirmation-heading">Ready to enrol {learner.name.split(' ')[0]}</h3>
              <p>Confirm the course package. The upload and signature link is ready to share; the learner’s status will update to enrolled.</p>
              <div className="enrolment-confirmation-summary"><span>{selectedPackage.name}</span><strong>{selectedPackage.price}</strong></div>
              <div className="enrolment-confirmation-summary"><span>Mobile upload link</span><strong>{qrCode ? 'Generated' : 'Generating'}</strong></div>
            </section>
          )}
        </div>

        <footer className="enrolment-wizard-footer">
          {step > 1 ? <button className="learners-secondary-button" onClick={goBack} type="button"><ArrowLeft size={15} />Back</button> : <button className="learners-secondary-button" onClick={onCancel} type="button">Cancel</button>}
          {step < 4
            ? <button className="learners-primary-button" disabled={step === 1 && !selectedPackage} onClick={continueWizard} type="button">{step === 3 ? 'Continue to confirmation' : 'Continue'}<ArrowRight size={15} /></button>
            : <button className="learners-primary-button" onClick={() => onComplete(selectedPackage.slug, selectedPackage.name)} type="button"><Check size={15} />Confirm enrolment</button>}
        </footer>
      </section>
    </div>
  )
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return <div className="enrolment-readonly-field"><span>{label}</span><strong>{value}</strong></div>
}
