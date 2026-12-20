import { useState, type FormEvent } from 'react'
import { Check, FileImage, FileText, ShieldCheck } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { site } from '@/content/site'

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
    if (!site.upload.documents.every((document) => fileNames[document.id])) {
      setError(site.upload.fileRequired)
      return
    }
    if (!signature.trim() || !consent) {
      setError(site.upload.signatureRequired)
      return
    }
    try {
      sessionStorage.setItem(`firstgear-upload-used:${token}`, '1')
    } catch {
      setError(site.upload.sessionError)
      return
    }
    setError('')
    setConsumed(true)
    setComplete(true)
  }

  if (!token || isExpired) {
    return (
      <main className="learner-upload-page">
        <section className="learner-upload-card"><span className="learner-upload-brand">{site.upload.brand}</span><h1>{isExpired ? site.upload.expiredTitle : site.upload.unavailableTitle}</h1><p>{isExpired ? site.upload.expiredDescription : site.upload.unavailableDescription}</p></section>
      </main>
    )
  }

  if (consumed === null) {
    return <main className="learner-upload-page"><section className="learner-upload-card"><span className="learner-upload-brand">{site.upload.brand}</span><h1>{site.upload.sessionUnavailableTitle}</h1><p>{site.upload.sessionUnavailableDescription}</p></section></main>
  }

  if (consumed && !complete) {
    return <main className="learner-upload-page"><section className="learner-upload-card"><span className="learner-upload-brand">{site.upload.brand}</span><h1>{site.upload.usedTitle}</h1><p>{site.upload.usedDescription}</p></section></main>
  }

  if (complete) {
    return (
      <main className="learner-upload-page">
        <section className="learner-upload-card learner-upload-success">
          <span className="learner-upload-success-icon"><Check size={24} /></span>
          <p className="role-eyebrow">{site.upload.eyebrow}</p>
          <h1>{site.upload.completeTitle}</h1>
          <p>{site.upload.completeDescription}</p>
          <small>{site.upload.demoNote}</small>
        </section>
      </main>
    )
  }

  return (
    <main className="learner-upload-page">
      <section className="learner-upload-card">
        <span className="learner-upload-brand">{site.upload.brand}</span>
        <p className="role-eyebrow">{site.upload.eyebrow}</p>
        <h1>{site.upload.title}</h1>
        <p className="learner-upload-intro">{site.upload.description}</p>
        <form className="learner-upload-form" onSubmit={submitUpload}>
          <div className="learner-upload-file-list">
            {site.upload.documents.map((document) => {
              const Icon = document.id === 'id-proof' ? ShieldCheck : document.id === 'address-proof' ? FileText : FileImage
              return (
                <label className="learner-upload-file" htmlFor={document.id} key={document.id}>
                  <span><Icon size={17} /><strong>{document.label}</strong></span>
                  <small>{fileNames[document.id] ?? site.upload.filePlaceholder}</small>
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
          <label className="learner-upload-signature">{site.upload.signatureLabel}<input autoComplete="name" onChange={(event) => setSignature(event.target.value)} placeholder={site.upload.fullName} required value={signature} /></label>
          <label className="learner-upload-consent"><input checked={consent} onChange={(event) => setConsent(event.target.checked)} required type="checkbox" /><span>{site.upload.signatureConsent}</span></label>
          {error && <p className="learner-upload-error" role="alert">{error}</p>}
          <button className="learners-primary-button" type="submit"><Check size={16} />{site.upload.submit}</button>
        </form>
        <p className="learner-upload-disclaimer">{site.upload.disclaimer}</p>
      </section>
    </main>
  )
}
