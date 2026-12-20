import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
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
import { api } from '@/lib/api'
import { prettyDate } from '@/lib/time'
import type { DocumentType, LearnerDocument } from '@/types/domain'

const documentKinds: { type: DocumentType; kind: string; icon: typeof Eye; description: string }[] = [
  { type: 'ID_PROOF', kind: 'ID proof', icon: ShieldCheck, description: 'Government-issued identity document' },
  { type: 'ADDRESS_PROOF', kind: 'Address proof', icon: FileText, description: 'Current residential address document' },
  { type: 'PHOTO', kind: 'Photo', icon: Image, description: 'Learner profile photograph' },
  { type: 'E_SIGNATURE', kind: 'Signature', icon: UserRound, description: 'Enrolment e-signature' },
]
const statusNames = { PENDING: 'Uploaded', VERIFIED: 'Verified', REJECTED: 'Re-verify' }

const statusClass = (status: string) => `vault-status vault-status--${status.toLowerCase().replace('-', '')}`

export function DocumentVaultPanel({ learner }: { learner: { id: string; name: string } }) {
  const [rejecting, setRejecting] = useState<{ id: string; kind: string } | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const documentsQuery = useQuery({ queryKey: ['documents', learner.id], queryFn: () => api.getDocuments(learner.id) })
  const open = useMutation({
    mutationFn: (document: LearnerDocument) => api.getDocumentUrl(learner.id, document.id),
    onSuccess: ({ url }) => { window.open(url, '_blank', 'noopener') },
  })
  const verify = useMutation({ mutationFn: api.verifyDocument })
  const reject = useMutation({
    mutationFn: (id: string) => api.rejectDocument(id, rejectReason.trim()),
    onSuccess: () => setRejecting(null),
  })
  const error = documentsQuery.error ?? open.error ?? verify.error ?? reject.error
  const documents = documentKinds.map((definition) => ({
    ...definition,
    document: documentsQuery.data
      ?.filter((item) => item.document_type === definition.type)
      .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))[0],
  }))

  return (
    <div className="learner-panel document-vault">
      <div className="document-vault-heading">
        <div><h3>Document Vault</h3><p>Review and manage {learner.name.split(' ')[0]}’s learner documents.</p></div>
        <span className="document-vault-count">{documents.filter(({ document }) => document?.status === 'VERIFIED').length}/{documents.length} verified</span>
      </div>
      <div className="document-vault-reuse-note"><ShieldCheck aria-hidden="true" size={17} /><span>Verified documents are reused for future courses</span></div>
      {error && <p className="document-vault-reason" role="alert">{error.message}</p>}
      <div className="document-vault-grid">
        {documents.map(({ document, type, kind, icon: Icon, description }) => {
          const status = document ? statusNames[document.status] : 'Pending'
          return (
            <article className="document-vault-card" key={type}>
              <header><span className="document-vault-icon"><Icon aria-hidden="true" size={18} /></span><span className={statusClass(status)}>{status}</span></header>
              <h4>{kind}</h4>
              <p>{description}</p>
              {document
                ? <div className="document-vault-file"><FileImage aria-hidden="true" size={15} /><span>Uploaded {prettyDate(document.created_at)}</span></div>
                : <div className="document-vault-file is-missing"><AlertCircle aria-hidden="true" size={15} /><span>{documentsQuery.isPending ? 'Loading…' : 'Awaiting upload'}</span></div>}
              <div className="document-vault-actions">
                <button disabled={!document || open.isPending} onClick={() => { if (document) open.mutate(document) }} type="button"><Eye size={14} />Open</button>
                <button className="is-verify" disabled={document?.status !== 'PENDING' || verify.isPending} onClick={() => { if (document) verify.mutate(document.id) }} type="button"><Check size={14} />Verify</button>
                <button className="is-reject" disabled={document?.status !== 'PENDING'} onClick={() => { if (document) setRejecting({ id: document.id, kind }); setRejectReason('') }} type="button"><X size={14} />Reject</button>
              </div>
            </article>
          )
        })}
      </div>

      {rejecting && (
        <div className="vault-modal-overlay vault-modal-overlay--nested" onMouseDown={(event) => { if (event.target === event.currentTarget) setRejecting(null) }}>
          <section aria-labelledby="vault-reject-title" aria-modal="true" className="vault-reject-modal" role="dialog">
            <header><span className="vault-reject-icon"><AlertCircle size={18} /></span><button aria-label="Close rejection dialog" className="learners-icon-button" onClick={() => setRejecting(null)} type="button"><X size={18} /></button></header>
            <h2 id="vault-reject-title">Reject {rejecting.kind.toLowerCase()}?</h2>
            <p>The document will be marked for re-verification. Write down what is wrong. The reason is kept in the audit trail.</p>
            <label htmlFor="vault-reject-reason">Reason for rejection</label>
            <textarea autoFocus id="vault-reject-reason" onChange={(event) => setRejectReason(event.target.value)} placeholder="e.g. The address is not readable" value={rejectReason} />
            <div className="vault-reject-footer"><button className="learners-secondary-button" onClick={() => setRejecting(null)} type="button">Cancel</button><button className="learners-primary-button" disabled={rejectReason.trim().length < 3 || reject.isPending} onClick={() => reject.mutate(rejecting.id)} type="button">Reject document</button></div>
          </section>
        </div>
      )}
    </div>
  )
}
