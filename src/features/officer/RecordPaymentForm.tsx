import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { api } from '@/lib/api'
import type { LearnerRecord, PaymentMethod } from '@/types/domain'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

export function RecordPaymentForm({ learner, onSaved, onCancel }: { learner: LearnerRecord; onSaved: (message: string) => void; onCancel: () => void }) {
  // One key per opened form, so a second click or a retry can never record the payment twice.
  const [key] = useState(() => crypto.randomUUID())
  const due = Number(learner.billing?.due ?? 0)
  const [amount, setAmount] = useState(due > 0 ? String(due) : '')
  const [method, setMethod] = useState<PaymentMethod>('UPI')
  const [reference, setReference] = useState('')
  const enrollmentId = learner.enrollment?.id
  const save = useMutation({
    mutationFn: () => api.recordPayment(learner.id, { idempotency_key: key, enrollment_id: enrollmentId ?? '', amount: Number(amount), method, reference: reference.trim() || null }),
    onSuccess: () => onSaved(`${currency.format(Number(amount))} payment recorded.`),
  })

  return (
    <form onSubmit={(event) => { event.preventDefault(); save.mutate() }}>
      {!enrollmentId && <p role="alert">Enrol the learner first. A payment belongs to a course.</p>}
      {save.error && <p role="alert">{save.error.message}</p>}
      <label>Amount<input min="0.01" onChange={(event) => setAmount(event.target.value)} required step="0.01" type="number" value={amount} /></label>
      <label>Payment method<select onChange={(event) => setMethod(event.target.value as PaymentMethod)} value={method}><option value="UPI">UPI</option><option value="CASH">Cash</option><option value="CARD">Card</option></select></label>
      <label>{method === 'CASH' ? 'Reference (optional)' : 'Reference'}<input maxLength={100} required={method !== 'CASH'} onChange={(event) => setReference(event.target.value)} placeholder="UPI or card reference" value={reference} /></label>
      <div className="learner-action-dialog-footer">
        <button className="learners-secondary-button" onClick={onCancel} type="button">Cancel</button>
        <button className="learners-primary-button" disabled={!enrollmentId || save.isPending} type="submit"><Plus aria-hidden="true" size={15} />Save payment</button>
      </div>
    </form>
  )
}
