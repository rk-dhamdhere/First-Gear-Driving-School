import { useState } from 'react'
import {
  AlertCircle,
  Check,
  Eye,
  FileImage,
  FileText,
  Image,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react'
import { useAudit } from '@/hooks/useAudit'
import type { VaultDocument, VaultDocumentStatus } from '@/features/officer/documentVaultData'

interface DocumentVaultPanelProps {
  learner: { id: string; name: string; index: number }
  documents: VaultDocument[]
  onChange: (documents: VaultDocument[]) => void
}

const documentKinds = [
  { kind: 'ID proof', icon: ShieldCheck, description: 'Government-issued identity document' },
  { kind: 'Address proof', icon: FileText, description: 'Current residential address document' },
  { kind: 'Photo', icon: Image, description: 'Learner profile photograph' },
  { kind: 'Signature', icon: UserRound, description: 'Enrolment e-signature' },
]

function statusClass(status: VaultDocumentStatus) {
  return `vault-status vault-status--${status.toLowerCase().replace('/', '').replace('-', '')}`
}

export function DocumentVaultPanel({ learner, documents, onChange }: DocumentVaultPanelProps) {
  const audit = useAudit()
  const [previewDocument, setPreviewDocument] = useState<VaultDocument | null>(null)
  const [rejectKind, setRejectKind] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState('')

  function updateDocument(kind: string, patch: Partial<VaultDocument>) {
    onChange(documents.map((document) => document.kind === kind ? { ...document, ...patch } : document))
  }

  function verifyDocument(document: VaultDocument) {
    updateDocument(document.kind, { status: 'Verified', reason: undefined })
    audit({
      action: 'Document verified',
      entityType: 'learner',
      entityId: learner.id,
      entityLabel: learner.name,
      before: { kind: document.kind, status: document.status },
      after: { kind: document.kind, status: 'Verified' },
      reason: `${document.kind} verified by officer.`,
    })
  }

  function rejectDocument() {
    if (!rejectKind || rejectReason.trim().length < 3) return
    const previousDocument = documents.find((document) => document.kind === rejectKind)
    updateDocument(rejectKind, { status: 'Re-verify', reason: rejectReason.trim() })
    audit({
      action: 'Document returned for re-verification',
      entityType: 'learner',
      entityId: learner.id,
      entityLabel: learner.name,
      before: { kind: rejectKind, status: previousDocument?.status ?? 'Unknown' },
      after: { kind: rejectKind, status: 'Re-verify' },
      reason: rejectReason.trim(),
    })
    setRejectKind(null)
    setRejectReason('')
  }

  return (
    <div className="learner-panel document-vault">
      <div className="document-vault-heading">
        <div><h3>Document Vault</h3><p>Review and manage {learner.name.split(' ')[0]}’s learner documents.</p></div>
        <span className="document-vault-count">{documents.filter((document) => document.status === 'Verified').length}/{documents.length} verified</span>
      </div>
      <div className="document-vault-reuse-note"><ShieldCheck aria-hidden="true" size={17} /><span>Verified documents are reused for future courses</span></div>
      <div className="document-vault-grid">
        {documents.map((document) => {
          const definition = documentKinds.find((item) => item.kind === document.kind) ?? documentKinds[0]
          const Icon = definition.icon
          const isPending = document.status === 'Pending'
          return (
            <article className="document-vault-card" key={document.kind}>
              <header><span className="document-vault-icon"><Icon aria-hidden="true" size={18} /></span><span className={statusClass(document.status)}>{document.status}</span></header>
              <h4>{document.kind}</h4>
              <p>{definition.description}</p>
              {document.fileName
                ? <div className="document-vault-file"><FileImage aria-hidden="true" size={15} /><span>{document.fileName}</span></div>
                : <div className="document-vault-file is-missing"><AlertCircle aria-hidden="true" size={15} /><span>Awaiting upload</span></div>}
              {document.uploadedAt && <small className="document-vault-upload-date">Uploaded {document.uploadedAt}</small>}
              {document.reason && <p className="document-vault-reason"><strong>Re-verify:</strong> {document.reason}</p>}
              <div className="document-vault-actions">
                <button disabled={isPending} onClick={() => setPreviewDocument(document)} type="button"><Eye size={14} />Preview</button>
                <button
                  className="is-verify"
                  disabled={isPending || document.status === 'Verified'}
                  onClick={() => verifyDocument(document)}
                  type="button"
                ><Check size={14} />Verify</button>
                <button
                  className="is-reject"
                  disabled={isPending}
                  onClick={() => { setRejectKind(document.kind); setRejectReason('') }}
                  type="button"
                ><X size={14} />Reject</button>
              </div>
            </article>
          )
        })}
      </div>

      {previewDocument && (
        <div className="vault-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewDocument(null) }}>
          <section aria-labelledby="vault-preview-title" aria-modal="true" className="vault-preview-modal" role="dialog">
            <header><div><span className="role-eyebrow">Document preview</span><h2 id="vault-preview-title">{previewDocument.kind}</h2></div><button aria-label="Close preview" className="learners-icon-button" onClick={() => setPreviewDocument(null)} type="button"><X size={18} /></button></header>
            <div className={`vault-preview-sheet vault-preview-sheet--${previewDocument.kind.toLowerCase().replace(/\s/g, '-')}`}>
              <span className="vault-preview-watermark">FIRSTGEAR · DEMO PREVIEW</span>
              {previewDocument.kind === 'Photo'
                ? <span className="vault-preview-photo">{learner.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
                : previewDocument.kind === 'Signature'
                  ? <span className="vault-preview-signature">{learner.name}</span>
                  : <><ShieldCheck size={28} /><strong>{previewDocument.kind}</strong><span>{learner.name}</span><small>Sample document preview · Sensitive details hidden</small></>}
              {previewDocument.kind === 'Photo' && <><strong>{learner.name}</strong><small>Profile photo · Sensitive image hidden in demo</small></>}
              {previewDocument.kind === 'Signature' && <small>Electronic signature preview · Demo record</small>}
              <span className="vault-preview-file">{previewDocument.fileName}</span>
            </div>
            <footer><span className={statusClass(previewDocument.status)}>{previewDocument.status}</span><button className="learners-secondary-button" onClick={() => setPreviewDocument(null)} type="button">Close preview</button></footer>
          </section>
        </div>
      )}

      {rejectKind && (
        <div className="vault-modal-overlay vault-modal-overlay--nested" onMouseDown={(event) => { if (event.target === event.currentTarget) setRejectKind(null) }}>
          <section aria-labelledby="vault-reject-title" aria-modal="true" className="vault-reject-modal" role="dialog">
            <header><span className="vault-reject-icon"><AlertCircle size={18} /></span><button aria-label="Close rejection dialog" className="learners-icon-button" onClick={() => setRejectKind(null)} type="button"><X size={18} /></button></header>
            <h2 id="vault-reject-title">Reject {rejectKind.toLowerCase()}?</h2>
            <p>The document will be marked for re-verification. Share a clear reason so the learner knows what to fix.</p>
            <label htmlFor="vault-reject-reason">Reason for rejection</label>
            <textarea autoFocus id="vault-reject-reason" onChange={(event) => setRejectReason(event.target.value)} placeholder="e.g. The address is not readable" value={rejectReason} />
            <div className="vault-reject-footer"><button className="learners-secondary-button" onClick={() => setRejectKind(null)} type="button">Cancel</button><button className="learners-primary-button" disabled={rejectReason.trim().length < 3} onClick={rejectDocument} type="button">Reject document</button></div>
          </section>
        </div>
      )}
    </div>
  )
}
