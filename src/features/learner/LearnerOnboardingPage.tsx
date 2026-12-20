import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, FileText, Image, RotateCcw, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { api } from '@/lib/api'
import { isLearnerAuthorized } from '@/lib/permissions'
import { prettyDate } from '@/lib/time'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import type { DocumentType } from '@/types/domain'
import '@/styles/learner-onboarding.css'

type OnboardingDocumentKey = Exclude<DocumentType, 'E_SIGNATURE'>
const signaturePurpose = 'FirstGear enrolment'
const statusLabels = { PENDING: 'Pending review', VERIFIED: 'Verified', REJECTED: 'Rejected, upload again' }

interface SelectedDocument {
  file: File
  fileName: string
  previewUrl?: string
  isImage: boolean
}

interface SignaturePoint {
  x: number
  y: number
}

type SignatureStroke = SignaturePoint[]

const documentFields: {
  key: OnboardingDocumentKey
  label: string
  description: string
  accept: string
  extensions: string[]
  maxBytes: number
}[] = [
  {
    key: 'ID_PROOF',
    label: 'ID proof',
    description: 'Upload a clear government-issued identity document.',
    accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
    extensions: ['pdf', 'jpg', 'jpeg', 'png'],
    maxBytes: 10 * 1024 * 1024,
  },
  {
    key: 'ADDRESS_PROOF',
    label: 'Address proof',
    description: 'Upload a recent document showing your current address.',
    accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
    extensions: ['pdf', 'jpg', 'jpeg', 'png'],
    maxBytes: 10 * 1024 * 1024,
  },
  {
    key: 'PHOTO',
    label: 'Photo',
    description: 'Use your camera or choose a recent profile photo.',
    accept: '.jpg,.jpeg,.png,image/jpeg,image/png',
    extensions: ['jpg', 'jpeg', 'png'],
    maxBytes: 5 * 1024 * 1024,
  },
]

function isAllowedFile(file: File, extensions: string[]) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  return Boolean(extension && extensions.includes(extension))
}

function drawStrokes(canvas: HTMLCanvasElement, strokes: SignatureStroke[]) {
  const bounds = canvas.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return
  const pixelRatio = window.devicePixelRatio || 1
  canvas.width = Math.round(bounds.width * pixelRatio)
  canvas.height = Math.round(bounds.height * pixelRatio)
  const context = canvas.getContext('2d')
  if (!context) return
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.lineWidth = 2.4
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.strokeStyle = '#224d38'
  context.fillStyle = '#224d38'
  for (const stroke of strokes) {
    if (!stroke.length) continue
    if (stroke.length === 1) {
      context.beginPath()
      context.arc(stroke[0].x, stroke[0].y, 1.2, 0, Math.PI * 2)
      context.fill()
      continue
    }
    context.beginPath()
    context.moveTo(stroke[0].x, stroke[0].y)
    for (const point of stroke.slice(1)) context.lineTo(point.x, point.y)
    context.stroke()
  }
}

export default function LearnerOnboardingPage() {
  const navigate = useNavigate()
  const portalAccount = useLearnerPortalStore((state) => state.account)
  const activeLearner = portalAccount?.type === 'learner' && isLearnerAuthorized(portalAccount, portalAccount.learnerId)
    ? portalAccount.learners.find((learner) => learner.id === portalAccount.learnerId)
    : undefined
  const documentsQuery = useQuery({
    queryKey: ['documents', activeLearner?.id],
    queryFn: () => api.getDocuments(activeLearner?.id ?? ''),
    enabled: Boolean(activeLearner),
  })
  // The newest upload of each type counts. A rejected one has to be sent again.
  const latestDocument = (type: DocumentType) => documentsQuery.data
    ?.filter((item) => item.document_type === type)
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))[0]
  const accepted = (type: DocumentType) => { const item = latestDocument(type); return item && item.status !== 'REJECTED' ? item : undefined }
  const [uploads, setUploads] = useState<Partial<Record<OnboardingDocumentKey, SelectedDocument>>>({})
  const [uploadErrors, setUploadErrors] = useState<Partial<Record<OnboardingDocumentKey, string>>>({})
  const [chosenStep, setStep] = useState<1 | 2 | 3 | null>(null)
  const submitted = [...documentFields.map((field) => field.key), 'E_SIGNATURE' as const].every(accepted)
  const step = chosenStep ?? (submitted ? 3 : 1)
  const [strokes, setStrokes] = useState<SignatureStroke[]>([])
  const [signatureError, setSignatureError] = useState('')
  const [consent, setConsent] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const currentStroke = useRef<SignaturePoint[]>([])
  const previewUrls = useRef<string[]>([])
  useEffect(() => {
    if (step !== 2 || !canvasRef.current) return
    const canvas = canvasRef.current
    const resizeObserver = new ResizeObserver(() => drawStrokes(canvas, strokes))
    resizeObserver.observe(canvas)
    drawStrokes(canvas, strokes)
    return () => resizeObserver.disconnect()
  }, [step, strokes])

  useEffect(() => () => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const submit = useMutation({
    mutationFn: async (signature: Blob) => {
      const learnerId = activeLearner?.id ?? ''
      for (const { key } of documentFields) {
        const upload = uploads[key]
        if (!upload) continue
        await api.uploadDocument(learnerId, key, upload.file)
        // Sent: a retry after a later failure must not send it twice.
        setUploads((current) => ({ ...current, [key]: undefined }))
      }
      const document = await api.uploadDocument(learnerId, 'E_SIGNATURE', signature)
      await api.signConsent(learnerId, signaturePurpose, document.id)
    },
    onSuccess: () => setStep(3),
  })

  if (!activeLearner) return <main className="learner-onboarding-page"><PermissionDenied description="This account does not have an authorized learner profile for onboarding." title="Permission denied" /></main>

  if (!documentsQuery.data) return <PageQueryState className="learner-onboarding-page" error={documentsQuery.error} errorTitle="Could not load your documents" isPending={documentsQuery.isPending} loadingLabel="Loading your documents" onRetry={() => { void documentsQuery.refetch() }} />

  function chooseFile(key: OnboardingDocumentKey, event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const definition = documentFields.find((field) => field.key === key)
    if (!definition) return
    if (!isAllowedFile(file, definition.extensions)) {
      setUploadErrors((current) => ({ ...current, [key]: `Choose a supported file: ${definition.extensions.join(', ')}.` }))
      return
    }
    if (file.size === 0 || file.size > definition.maxBytes) {
      const maxSize = key === 'PHOTO' ? '5 MB' : '10 MB'
      setUploadErrors((current) => ({ ...current, [key]: `File must be smaller than ${maxSize}.` }))
      return
    }

    const isImage = file.type.startsWith('image/') || key === 'PHOTO'
    const previewUrl = isImage ? URL.createObjectURL(file) : undefined
    if (previewUrl) previewUrls.current.push(previewUrl)
    setUploads((current) => ({ ...current, [key]: { file, fileName: file.name, previewUrl, isImage } }))
    setUploadErrors((current) => ({ ...current, [key]: undefined }))
  }

  function validateDocuments() {
    const errors: Partial<Record<OnboardingDocumentKey, string>> = {}
    for (const field of documentFields) {
      if (uploadErrors[field.key]) errors[field.key] = uploadErrors[field.key]
      else if (!uploads[field.key] && !accepted(field.key)) errors[field.key] = `${field.label} is required.`
    }
    setUploadErrors(errors)
    return Object.keys(errors).length === 0
  }

  function pointFromEvent(event: PointerEvent<HTMLCanvasElement>): SignaturePoint {
    const bounds = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  function startStroke(event: PointerEvent<HTMLCanvasElement>) {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    currentStroke.current = [pointFromEvent(event)]
    const context = event.currentTarget.getContext('2d')
    if (!context) {
      setSignatureError('Signature canvas is unavailable in this browser.')
      return
    }
    const point = currentStroke.current[0]
    context.beginPath()
    context.arc(point.x, point.y, 1.2, 0, Math.PI * 2)
    context.fill()
    setSignatureError('')
  }

  function continueStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (!currentStroke.current.length || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    event.preventDefault()
    const point = pointFromEvent(event)
    const previous = currentStroke.current[currentStroke.current.length - 1]
    const context = event.currentTarget.getContext('2d')
    if (!context) return
    context.beginPath()
    context.moveTo(previous.x, previous.y)
    context.lineTo(point.x, point.y)
    context.stroke()
    currentStroke.current.push(point)
  }

  function endStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (!currentStroke.current.length) return
    setStrokes((current) => [...current, currentStroke.current])
    currentStroke.current = []
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  function finishOnboarding() {
    if (!activeLearner) return
    if (!strokes.length) {
      setSignatureError('Please add your signature before continuing.')
      return
    }
    if (!consent) {
      setSignatureError('Please accept the e-signature consent to continue.')
      return
    }
    setSignatureError('')
    canvasRef.current?.toBlob((blob) => {
      if (blob) submit.mutate(blob)
      else setSignatureError('Your signature could not be read. Clear it and sign again.')
    }, 'image/png')
  }

  function restartOnboarding() {
    setUploads({})
    setUploadErrors({})
    setStrokes([])
    setConsent(false)
    setSignatureError('')
    setStep(1)
  }

  const signature = latestDocument('E_SIGNATURE')

  return (
    <main className="learner-onboarding-page">
      <header className="learner-onboarding-heading">
        <p>LEARNER PROFILE · {activeLearner.name}</p>
        <h1>Finish your onboarding</h1>
        <span>Complete your documents and e-signature to prepare your learner profile.</span>
      </header>

      <ol aria-label="Onboarding progress" className="learner-onboarding-stepper">
        {['Documents', 'E-signature', 'Complete'].map((label, index) => {
          const number = index + 1
          const complete = step > number
          return (
            <li className={`${step === number ? 'is-current' : ''}${complete ? ' is-complete' : ''}`} key={label}>
              <span>{complete ? <Check size={14} /> : number}</span>
              <small>{label}</small>
            </li>
          )
        })}
      </ol>

      {step === 1 && (
        <section aria-labelledby="learner-onboarding-documents-title" className="learner-onboarding-card">
          <div className="learner-onboarding-step-heading">
            <span>STEP 1 OF 3</span>
            <h2 id="learner-onboarding-documents-title">Upload your documents</h2>
            <p>Your files are stored privately. Only you and the FirstGear office can open them.</p>
          </div>
          <div className="learner-onboarding-documents">
            {documentFields.map((field) => {
              const selected = uploads[field.key]
              const Icon = field.key === 'PHOTO' ? Image : FileText
              return (
                <article className={`learner-onboarding-document${uploadErrors[field.key] ? ' has-error' : ''}`} key={field.key}>
                  <header><span><Icon size={17} /></span><div><h3>{field.label}</h3><p>{field.description}</p></div></header>
                  {selected ? (
                    <div className="learner-onboarding-preview">
                      {selected.previewUrl && selected.isImage
                        ? <img alt={`Preview of ${field.label}`} src={selected.previewUrl} />
                        : <span className="learner-onboarding-file-icon"><FileText size={22} />PDF preview</span>}
                      <strong title={selected.fileName}>{selected.fileName}</strong>
                      <button aria-label={`Remove ${field.label}`} onClick={() => {
                        setUploads((current) => ({ ...current, [field.key]: undefined }))
                        setUploadErrors((current) => ({ ...current, [field.key]: undefined }))
                      }} type="button">Remove</button>
                    </div>
                  ) : (
                    <div className="learner-onboarding-file-actions">
                      {field.key === 'PHOTO' && (
                        <>
                          <label className="learner-onboarding-picker learner-onboarding-picker--camera">
                            <Image size={15} />Take photo
                            <input accept={field.accept} capture="environment" onChange={(event) => chooseFile(field.key, event)} type="file" />
                          </label>
                          <label className="learner-onboarding-picker">
                            <Upload size={15} />Choose from gallery
                            <input accept={field.accept} onChange={(event) => chooseFile(field.key, event)} type="file" />
                          </label>
                        </>
                      )}
                      {field.key !== 'PHOTO' && (
                        <label className="learner-onboarding-picker">
                          <Upload size={15} />Choose file
                          <input accept={field.accept} onChange={(event) => chooseFile(field.key, event)} type="file" />
                        </label>
                      )}
                    </div>
                  )}
                  {uploadErrors[field.key] && <p className="learner-onboarding-field-error" role="alert">{uploadErrors[field.key]}</p>}
                  {!uploadErrors[field.key] && <small className="learner-onboarding-file-hint">{!selected && accepted(field.key) ? 'Already uploaded. Choose a file only to replace it.' : field.key === 'PHOTO' ? 'JPG or PNG · up to 5 MB' : 'PDF, JPG, or PNG · up to 10 MB'}</small>}
                </article>
              )
            })}
          </div>
          <div className="learner-onboarding-actions">
            <button className="learner-onboarding-secondary" onClick={() => navigate('/learner')} type="button"><ArrowLeft size={15} />Back</button>
            <button className="learner-onboarding-primary" onClick={() => {
              if (validateDocuments()) setStep(2)
            }} type="button">Continue <ArrowRight size={15} /></button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section aria-labelledby="learner-onboarding-signature-title" className="learner-onboarding-card">
          <div className="learner-onboarding-step-heading">
            <span>STEP 2 OF 3</span>
            <h2 id="learner-onboarding-signature-title">Sign your enrolment</h2>
            <p>Draw your signature in the box below using your finger, stylus, or mouse.</p>
          </div>
          <div className="learner-onboarding-signature-wrap">
            <div className="learner-onboarding-canvas-tools">
              <span>Signature · {activeLearner.name}</span>
              <div>
                <button aria-label="Undo last signature stroke" disabled={!strokes.length} onClick={() => setStrokes((current) => current.slice(0, -1))} type="button"><RotateCcw size={14} />Undo</button>
                <button aria-label="Clear signature" disabled={!strokes.length} onClick={() => setStrokes([])} type="button"><Trash2 size={14} />Clear</button>
              </div>
            </div>
            <canvas
              aria-label="Draw your e-signature"
              className="learner-onboarding-signature-canvas"
              onPointerCancel={endStroke}
              onPointerDown={startStroke}
              onPointerMove={continueStroke}
              onPointerUp={endStroke}
              ref={canvasRef}
              role="img"
            />
            <small>Sign inside the box. Your signature is attached to this onboarding submission.</small>
          </div>
          <label className="learner-onboarding-consent">
            <input checked={consent} onChange={(event) => {
              setConsent(event.target.checked)
              setSignatureError('')
            }} type="checkbox" />
            <span>I agree to use this drawn signature as my electronic signature for FirstGear enrolment and confirm the details I provided are accurate.</span>
          </label>
          {(signatureError || submit.error) && <p className="learner-onboarding-field-error" role="alert">{signatureError || submit.error?.message}</p>}
          <div className="learner-onboarding-actions">
            <button className="learner-onboarding-secondary" onClick={() => setStep(1)} type="button"><ArrowLeft size={15} />Back</button>
            <button className="learner-onboarding-primary" disabled={submit.isPending} onClick={finishOnboarding} type="button">{submit.isPending ? 'Uploading…' : 'Submit onboarding'} <Check size={15} /></button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section aria-labelledby="learner-onboarding-success-title" className="learner-onboarding-card learner-onboarding-success">
          <span className="learner-onboarding-success-icon"><CheckCircle2 size={26} /></span>
          <p className="learner-onboarding-success-eyebrow">ONBOARDING SUBMITTED</p>
          <h2 id="learner-onboarding-success-title">You’re all set, {activeLearner.name.split(' ')[0]}</h2>
          <p>Your documents and e-signature are ready for the FirstGear team to review.</p>
          <div className="learner-onboarding-status-list">
            <h3>Verification status</h3>
            {documentFields.map((field) => (
              <article key={field.key}>
                <span><FileText size={15} />{field.label}</span>
                <strong className="learner-onboarding-status-pending"><i />{statusLabels[latestDocument(field.key)?.status ?? 'PENDING']}</strong>
              </article>
            ))}
            <article>
              <span><ShieldCheck size={15} />E-signature<small>{signature ? `Submitted ${prettyDate(signature.created_at)}` : 'Not submitted'}</small></span>
              <strong className="learner-onboarding-status-submitted"><Check size={13} />Submitted</strong>
            </article>
          </div>
          <div className="learner-onboarding-actions">
            <button className="learner-onboarding-secondary" onClick={restartOnboarding} type="button">Send new documents</button>
            <button className="learner-onboarding-primary" onClick={() => navigate('/learner')} type="button">Return to account <ArrowRight size={15} /></button>
          </div>
        </section>
      )}
    </main>
  )
}
