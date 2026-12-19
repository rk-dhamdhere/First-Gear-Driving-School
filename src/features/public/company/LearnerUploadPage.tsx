import { useState, type FormEvent } from 'react'
import { Check, FileImage, FileText, ShieldCheck } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'

const requiredDocuments = [
  { id: 'id-proof', label: 'ID proof', accept: '.pdf,.jpg,.jpeg,.png', icon: ShieldCheck },
  { id: 'address-proof', label: 'Address proof', accept: '.pdf,.jpg,.jpeg,.png', icon: FileText },
  { id: 'photo', label: 'Profile photo', accept: '.jpg,.jpeg,.png', icon: FileImage },
  { id: 'signature-file', label: 'Signature image', accept: '.jpg,.jpeg,.png', icon: FileImage },
]

function getConsumedState(token: string | null): boolean | null {
  if (!token) return false
  try {
    return sessionStorage.getItem(`firstgear-upload-used:${token}`) === '1'
  } catch {
    return null
  }
}

export default function LearnerUploadPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const expiryParameter = searchParams.get('expires')
  const expiresAt = expiryParameter ? Number(expiryParameter) : Number.NaN
  const [expired, setExpired] = useState(false)
  const isExpired = expired || !Number.isFinite(expiresAt) || expiresAt <= 0
  const [consumed, setConsumed] = useState<boolean | null>(() => getConsumedState(token))
  const [fileNames, setFileNames] = useState<Record<string, string>>({})
  const [signature, setSignature] = useState('')
  const [consent, setConsent] = useState(false)
  const [complete, setComplete] = useState(false)
  const [error, setError] = useState('')

  function submitUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (Date.now() > expiresAt) {
      setExpired(true)
      return
    }
    if (!requiredDocuments.every((document) => fileNames[document.id])) {
      setError('Please choose a file for each required document.')
      return
    }
    if (!signature.trim() || !consent) {
      setError('Enter your full name and accept the e-signature consent.')
      return
    }
    try {
      sessionStorage.setItem(`firstgear-upload-used:${token}`, '1')
    } catch {
      setError('This browser could not secure the one-time upload session. Please reopen the link or contact FirstGear.')
      return
    }
    setError('')
    setConsumed(true)
    setComplete(true)
  }

  if (!token || isExpired) {
    return (
      <main className="learner-upload-page">
        <section className="learner-upload-card"><span className="learner-upload-brand">FG</span><h1>{isExpired ? 'Upload link expired' : 'Upload link unavailable'}</h1><p>{isExpired ? 'This one-time document link has expired. Ask your FirstGear officer to share a new link.' : 'This document link is missing its unique access token. Ask your FirstGear officer to share a new link.'}</p></section>
      </main>
    )
  }

  if (consumed === null) {
    return <main className="learner-upload-page"><section className="learner-upload-card"><span className="learner-upload-brand">FG</span><h1>Upload session unavailable</h1><p>This browser can’t validate the one-time session. Open the link in a supported browser or contact FirstGear.</p></section></main>
  }

  if (consumed && !complete) {
    return <main className="learner-upload-page"><section className="learner-upload-card"><span className="learner-upload-brand">FG</span><h1>Link already used</h1><p>This one-time upload session has already been submitted. Ask your FirstGear officer if you need to update a document.</p></section></main>
  }

  if (complete) {
    return (
      <main className="learner-upload-page">
        <section className="learner-upload-card learner-upload-success">
          <span className="learner-upload-success-icon"><Check size={24} /></span>
          <p className="role-eyebrow">FirstGear enrolment</p>
          <h1>Details received</h1>
          <p>Your document selections and e-signature are ready for FirstGear to review.</p>
          <small>This demo doesn’t upload or store files. Connect the document service to complete submission.</small>
        </section>
      </main>
    )
  }

  return (
    <main className="learner-upload-page">
      <section className="learner-upload-card">
        <span className="learner-upload-brand">FG</span>
        <p className="role-eyebrow">FirstGear enrolment</p>
        <h1>Upload your documents</h1>
        <p className="learner-upload-intro">Add the requested documents and sign your enrolment agreement. You can complete this on your phone.</p>
        <form className="learner-upload-form" onSubmit={submitUpload}>
          <div className="learner-upload-file-list">
            {requiredDocuments.map((document) => {
              const Icon = document.icon
              return (
                <label className="learner-upload-file" htmlFor={document.id} key={document.id}>
                  <span><Icon size={17} /><strong>{document.label}</strong></span>
                  <small>{fileNames[document.id] ?? 'Choose a PDF or image'}</small>
                  <input
                    accept={document.accept}
                    id={document.id}
                    onChange={(event) => {
                      const fileName = event.target.files?.[0]?.name
                      if (fileName) setFileNames((current) => ({ ...current, [document.id]: fileName }))
                    }}
                    required
                    type="file"
                  />
                </label>
              )
            })}
          </div>
          <label className="learner-upload-signature">Type your full name to e-sign<input autoComplete="name" onChange={(event) => setSignature(event.target.value)} placeholder="Full legal name" required value={signature} /></label>
          <label className="learner-upload-consent"><input checked={consent} onChange={(event) => setConsent(event.target.checked)} required type="checkbox" /><span>I agree to use my typed name as my electronic signature for this enrolment.</span></label>
          {error && <p className="learner-upload-error" role="alert">{error}</p>}
          <button className="learners-primary-button" type="submit"><Check size={16} />Review and submit</button>
        </form>
        <p className="learner-upload-disclaimer">Demo upload session: selected files stay in this browser and are not sent to a server.</p>
      </section>
    </main>
  )
}
