import { useState, type ReactNode } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  ArrowDownLeft,
  Banknote,
  Check,
  CreditCard,
  Plus,
  ReceiptText,
  Search,
  Undo2,
  WalletCards,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { Can } from '@/components/shared/Can'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { prettyDate, schoolDate } from '@/lib/time'
import type { Invoice, LearnerRecord, Payment, PaymentMethod } from '@/types/domain'
import '@/styles/officer-payments.css'

/** One ledger line: a payment, or an adjustment linked to it. */
type LedgerEntry = {
  id: string
  learner: LearnerRecord
  payment: Payment
  amount: number
  isAdjustment: boolean
  reference: string
  date: string
}
/** `id` is also the payment's idempotency key, so saving again never records it twice. */
type Tender = { id: string; mode: PaymentMethod; amount: string }

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
})

const modeLabels: Record<PaymentMethod, string> = { CASH: 'Cash', CARD: 'Card', UPI: 'UPI' }
const newTender = (mode: PaymentMethod): Tender => ({ id: crypto.randomUUID(), mode, amount: '' })
const balanceOf = (learner: LearnerRecord | undefined) => Math.max(Number(learner?.billing?.due ?? 0), 0)
const keptOf = (payment: Payment) => payment.adjustments.reduce((sum, item) => sum + Number(item.amount), Number(payment.amount))

function ledgerOf(learners: LearnerRecord[]): LedgerEntry[] {
  return learners.flatMap((learner) => (learner.billing?.payments ?? []).flatMap((payment) => {
    const reference = payment.reference ?? `FG-${payment.id.slice(0, 8)}`
    return [
      { id: payment.id, learner, payment, amount: Number(payment.amount), isAdjustment: false, reference, date: payment.paid_at },
      ...payment.adjustments.map((item) => ({
        id: item.id, learner, payment, amount: Number(item.amount), isAdjustment: true, reference: item.reason, date: item.created_at,
      })),
    ]
  })).sort((left, right) => Date.parse(right.date) - Date.parse(left.date))
}

export default function PaymentsPage() {
  const recordsQuery = useQuery({ queryKey: ['learner-records'], queryFn: api.getLearnerRecords })
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [refundEntry, setRefundEntry] = useState<LedgerEntry | null>(null)
  const [refundKey, setRefundKey] = useState('')
  const [refundAmount, setRefundAmount] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [selectedLearnerId, setSelectedLearnerId] = useState('')
  const [tenders, setTenders] = useState<Tender[]>([])
  const [paymentReference, setPaymentReference] = useState('')
  const needsReference = tenders.some((tender) => tender.mode !== 'CASH')
  const [invoiceLearner, setInvoiceLearner] = useState<LearnerRecord | null>(null)
  const [invoiceKey, setInvoiceKey] = useState('')
  const [invoiceKind, setInvoiceKind] = useState<Invoice['kind']>('COURSE')
  const [schoolFee, setSchoolFee] = useState('')
  const [licenceFee, setLicenceFee] = useState('0')

  const learners = (recordsQuery.data ?? []).filter((learner) => learner.enrollment)
  const ledger = ledgerOf(learners)
  const term = search.trim().toLowerCase()
  const filteredEntries = ledger.filter((entry) =>
    `${entry.learner.name} ${entry.learner.course?.name ?? ''} ${entry.reference}`.toLowerCase().includes(term))

  const today = schoolDate()
  const collectedToday = ledger.filter((entry) => schoolDate(entry.date) === today).reduce((sum, entry) => sum + entry.amount, 0)
  const pendingDues = learners.reduce((sum, learner) => sum + balanceOf(learner), 0)
  const totalRefunds = -ledger.filter((entry) => entry.isAdjustment).reduce((sum, entry) => sum + entry.amount, 0)
  const selectedLearner = learners.find((learner) => learner.id === selectedLearnerId)
  const tenderTotal = tenders.reduce((sum, tender) => sum + (Number(tender.amount) || 0), 0)
  const remainingBalance = Math.max(balanceOf(selectedLearner) - tenderTotal, 0)
  const refundRemaining = refundEntry ? keptOf(refundEntry.payment) : 0

  const pay = useMutation({
    mutationFn: async (learner: LearnerRecord) => {
      for (const tender of tenders) {
        await api.recordPayment(learner.id, {
          idempotency_key: tender.id, enrollment_id: learner.enrollment?.id ?? '', amount: Number(tender.amount),
          method: tender.mode, reference: paymentReference.trim() || null,
        })
        // Saved tenders leave the form, so after a failure only the rest is sent again.
        setTenders((current) => current.filter((item) => item.id !== tender.id))
      }
      return `${currency.format(tenderTotal)} payment recorded for ${learner.name}.`
    },
    onSuccess: (message) => { setNotice(message); setPaymentOpen(false) },
  })
  const refund = useMutation({
    mutationFn: (entry: LedgerEntry) => api.adjustPayment(entry.learner.id, entry.payment.id, refundKey, -Number(refundAmount), refundReason.trim()),
    onSuccess: (_, entry) => { setNotice(`Refund of ${currency.format(Number(refundAmount))} linked to ${entry.reference}.`); setRefundEntry(null) },
  })
  const issue = useMutation({
    mutationFn: (learner: LearnerRecord) => api.createInvoice(learner.id, {
      idempotency_key: invoiceKey, enrollment_id: learner.enrollment?.id ?? '', kind: invoiceKind,
      school_fee_amount: Number(schoolFee) || 0, govt_licence_fee_amount: Number(licenceFee) || 0,
    }),
  })

  function openPaymentDialog() {
    setSelectedLearnerId((learners.find((learner) => balanceOf(learner) > 0) ?? learners[0])?.id ?? '')
    setTenders([newTender('UPI')])
    setPaymentReference('')
    pay.reset()
    setPaymentOpen(true)
  }

  function openRefund(entry: LedgerEntry) {
    setRefundEntry(entry)
    setRefundKey(crypto.randomUUID())
    setRefundAmount(String(keptOf(entry.payment)))
    setRefundReason('')
    refund.reset()
  }

  function openInvoice(learner: LearnerRecord | undefined) {
    if (!learner) return
    const invoiced = (learner.billing?.invoices ?? [])
      .filter((item) => item.kind === 'COURSE' && item.enrollment_id === learner.enrollment?.id)
      .reduce((sum, item) => sum + Number(item.school_fee_amount), 0)
    setInvoiceLearner(learner)
    setInvoiceKey(crypto.randomUUID())
    setInvoiceKind('COURSE')
    setSchoolFee(String(Math.max(Number(learner.enrollment?.agreed_price ?? 0) - invoiced, 0)))
    setLicenceFee('0')
    issue.reset()
  }

  if (!recordsQuery.data) return <PageQueryState
    className="officer-payments-page"
    error={recordsQuery.error}
    errorTitle="Could not load payments"
    isPending={recordsQuery.isPending}
    loadingLabel="Loading payment register"
    onRetry={() => { void recordsQuery.refetch() }}
  />

  return (
    <main className="officer-payments-page">
      <header className="payments-heading">
        <div>
          <p className="payments-eyebrow">OFFICER WORKSPACE / FINANCE</p>
          <h1>Payments</h1>
          <p>Collections, learner balances, refunds, and GST invoices.</p>
        </div>
        <div className="payments-heading-actions">
          <Can action="payment.invoice.gst.view"><button type="button" className="payments-secondary-button" disabled={!learners.length} onClick={() => openInvoice(learners[0])}><ReceiptText size={15} /> Generate invoice</button></Can>
          <Can action="payment.record"><button type="button" className="payments-primary-button" disabled={!learners.length} onClick={openPaymentDialog}><Plus size={16} /> Record payment</button></Can>
        </div>
      </header>

      {notice && <div className="payments-notice" role="status"><Check size={16} /><span>{notice}</span><button aria-label="Dismiss update" type="button" onClick={() => setNotice('')}><X size={15} /></button></div>}

      <section className="payments-summary" aria-label="Payment summary">
        <SummaryCard icon={<ArrowDownLeft size={17} />} label="Collected today" value={currency.format(collectedToday)} detail={`${prettyDate(today)} · after refunds`} tone="green" />
        <SummaryCard icon={<WalletCards size={17} />} label="Pending dues" value={currency.format(pendingDues)} detail={`${learners.filter((learner) => balanceOf(learner) > 0).length} learners with a balance`} tone="amber" />
        <SummaryCard icon={<Undo2 size={17} />} label="Refunds" value={currency.format(totalRefunds || 0)} detail="Linked adjustments · all time" tone="blue" />
      </section>

      <section className="payments-table-panel">
        <header className="payments-table-header">
          <div><h2>Payments</h2><p>{filteredEntries.length} ledger entries · refunds remain linked adjustments</p></div>
          <label className="payments-search"><Search size={15} /><input aria-label="Search payments" placeholder="Search learner, course, reference…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        </header>
        <div className="payments-table-scroll">
          <table className="payments-table">
            <thead><tr><th>Learner</th><th>Course</th><th>Amount</th><th>Mode</th><th>Reference</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {filteredEntries.map((entry) => (
                <tr key={entry.id} className={entry.isAdjustment ? 'is-adjustment' : ''}>
                  <td><strong>{entry.learner.name}</strong>{entry.isAdjustment && <small>Adjustment for {entry.payment.reference ?? `FG-${entry.payment.id.slice(0, 8)}`}</small>}</td>
                  <td>{entry.learner.course?.name ?? 'Course not assigned'}</td>
                  <td className={entry.amount < 0 ? 'payments-negative-amount' : ''}>{currency.format(entry.amount)}</td>
                  <td><span className="payments-mode"><ModeIcon mode={entry.payment.method} />{modeLabels[entry.payment.method]}</span></td>
                  <td className="payments-reference">{entry.reference}</td>
                  <td>{prettyDate(entry.date)}</td>
                  <td><span className={`payments-status payments-status--${entry.isAdjustment ? 'refunded' : 'paid'}`}>{entry.isAdjustment ? 'Adjustment' : 'paid'}</span></td>
                  <td>{entry.isAdjustment
                    ? <span className="payments-linked-label">Linked</span>
                    : keptOf(entry.payment) > 0
                      ? <Can action="payment.reverseViaAdjustment"><button className="payments-row-action" type="button" onClick={() => openRefund(entry)}>Reverse via adjustment</button></Can>
                      : <span className="payments-no-action">—</span>}</td>
                </tr>
              ))}
              {!filteredEntries.length && <tr><td className="payments-empty" colSpan={8}>No matching payment entries.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {paymentOpen && (
        <Can action="payment.record">
        <div className="payments-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentOpen(false) }}>
          <form className="payments-dialog" role="dialog" aria-modal="true" aria-labelledby="record-payment-title" onSubmit={(event) => { event.preventDefault(); if (selectedLearner) pay.mutate(selectedLearner) }}>
            <DialogHeader eyebrow="NEW COLLECTION" title="Record payment" subtitle="Record a full, partial, or split-tender payment." onClose={() => setPaymentOpen(false)} />
            {pay.error && <p className="payments-form-error" role="alert">{pay.error.message}</p>}
            <label className="payments-field">Learner
              <select required value={selectedLearnerId} onChange={(event) => setSelectedLearnerId(event.target.value)}>
                {learners.map((learner) => <option key={learner.id} value={learner.id}>{learner.name} · {learner.course?.name ?? 'Course'}</option>)}
              </select>
            </label>
            <div className="payments-balance-preview">
              <span>Current balance</span><strong>{currency.format(balanceOf(selectedLearner))}</strong>
              <small>After this payment: {currency.format(remainingBalance)}</small>
            </div>
            <div className="payments-tenders-header"><strong>Payment split</strong><button type="button" className="payments-add-tender" onClick={() => setTenders((current) => [...current, newTender('CASH')])}><Plus size={13} /> Add tender</button></div>
            <div className="payments-tender-list">
              {tenders.map((tender, index) => (
                <div className="payments-tender-row" key={tender.id}>
                  <label className="payments-field">Mode
                    <select value={tender.mode} onChange={(event) => setTenders((current) => current.map((item) => item.id === tender.id ? { ...item, mode: event.target.value as PaymentMethod } : item))}>
                      <option value="CASH">Cash</option><option value="CARD">Card</option><option value="UPI">UPI</option>
                    </select>
                  </label>
                  <label className="payments-field">Amount
                    <input type="number" min="0.01" step="0.01" required value={tender.amount} placeholder="₹ amount" onChange={(event) => setTenders((current) => current.map((item) => item.id === tender.id ? { ...item, amount: event.target.value } : item))} />
                  </label>
                  {tenders.length > 1 && <button className="payments-remove-tender" type="button" aria-label={`Remove tender ${index + 1}`} onClick={() => setTenders((current) => current.filter((item) => item.id !== tender.id))}><X size={15} /></button>}
                </div>
              ))}
            </div>
            <label className="payments-field">Reference <span className="payments-optional">{needsReference ? 'Needed for card and UPI' : 'Optional'}</span>
              <input required={needsReference} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Receipt or transaction reference" />
            </label>
            {tenderTotal > balanceOf(selectedLearner) && <p className="payments-form-error" role="alert">Total exceeds the learner’s outstanding balance.</p>}
            <footer className="payments-dialog-actions"><button type="button" className="payments-secondary-button" onClick={() => setPaymentOpen(false)}>Cancel</button><button type="submit" className="payments-primary-button" disabled={!selectedLearner || pay.isPending || tenderTotal <= 0 || tenderTotal > balanceOf(selectedLearner)}><Check size={15} /> Save payment · {currency.format(tenderTotal)}</button></footer>
          </form>
        </div>
        </Can>
      )}

      {refundEntry && (
        <Can action="payment.reverseViaAdjustment">
        <div className="payments-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setRefundEntry(null) }}>
          <form className="payments-dialog payments-dialog--compact" role="dialog" aria-modal="true" aria-labelledby="refund-title" onSubmit={(event) => { event.preventDefault(); refund.mutate(refundEntry) }}>
            <DialogHeader eyebrow="LINKED ADJUSTMENT" title="Reverse via adjustment" subtitle={`New adjustment linked to ${refundEntry.reference}. Original payment remains unchanged in the ledger.`} onClose={() => setRefundEntry(null)} />
            <div className="payments-linked-source"><Undo2 size={16} /><div><strong>{refundEntry.learner.name}</strong><span>Original {currency.format(refundEntry.amount)} · {modeLabels[refundEntry.payment.method]}</span></div></div>
            <label className="payments-field">Refund amount
              <input type="number" min="0.01" max={refundRemaining} step="0.01" required value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} />
            </label>
            <label className="payments-field">Reason
              <input required maxLength={300} value={refundReason} onChange={(event) => setRefundReason(event.target.value)} placeholder="Why the money is going back" />
            </label>
            {refund.error && <p className="payments-form-error" role="alert">{refund.error.message}</p>}
            <p className="payments-refund-limit">Available to refund: {currency.format(refundRemaining)}</p>
            <footer className="payments-dialog-actions"><button type="button" className="payments-secondary-button" onClick={() => setRefundEntry(null)}>Cancel</button><button type="submit" className="payments-primary-button payments-refund-submit" disabled={refund.isPending || !Number(refundAmount) || Number(refundAmount) > refundRemaining || !refundReason.trim()}><Undo2 size={15} /> Create adjustment</button></footer>
          </form>
        </div>
        </Can>
      )}

      {invoiceLearner && (
        <Can action="payment.invoice.gst.view">
        <div className="payments-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setInvoiceLearner(null) }}>
          <form className="payments-dialog payments-invoice-dialog" role="dialog" aria-modal="true" aria-labelledby="invoice-title" onSubmit={(event) => { event.preventDefault(); issue.mutate(invoiceLearner) }}>
            <DialogHeader eyebrow="TAX INVOICE" title="GST invoice" subtitle="The server works out GST on the school fee and gives the invoice its number. The government licence fee is separate and not taxed." onClose={() => setInvoiceLearner(null)} />
            <div className="payments-invoice-layout">
              <fieldset className="payments-invoice-controls" disabled={Boolean(issue.data)}>
                <label className="payments-field">Learner
                  <select value={invoiceLearner.id} onChange={(event) => openInvoice(learners.find((item) => item.id === event.target.value))}>
                    {learners.map((learner) => <option key={learner.id} value={learner.id}>{learner.name}</option>)}
                  </select>
                </label>
                <label className="payments-field">Invoice for
                  <select value={invoiceKind} onChange={(event) => setInvoiceKind(event.target.value as Invoice['kind'])}>
                    <option value="COURSE">Course, up to the agreed price</option><option value="EXTRA">Extra lessons</option>
                  </select>
                </label>
                <label className="payments-field">School fee
                  <input type="number" min="0" step="0.01" value={schoolFee} onChange={(event) => setSchoolFee(event.target.value)} />
                </label>
                <label className="payments-field">Government licence fee
                  <input type="number" min="0" step="0.01" value={licenceFee} onChange={(event) => setLicenceFee(event.target.value)} />
                </label>
              </fieldset>
              <article className="payments-invoice-preview" aria-label="Invoice">
                <div className="payments-invoice-brand"><span>FG</span><div><strong>FirstGear Driving School</strong><small>TAX INVOICE</small></div></div>
                <div className="payments-invoice-number"><span>INVOICE</span><strong>{issue.data?.invoice_number ?? 'Not issued yet'}</strong></div>
                <div className="payments-invoice-customer"><small>BILL TO</small><strong>{invoiceLearner.name}</strong><span>{invoiceLearner.course?.name}</span></div>
                <div className="payments-invoice-lines">
                  <div className="payments-invoice-line payments-invoice-line--head"><span>Description</span><span>Amount</span></div>
                  <div className="payments-invoice-line"><span>School fee</span><strong>{currency.format(Number(issue.data?.school_fee_amount ?? schoolFee) || 0)}</strong></div>
                  <div className="payments-invoice-line"><span>GST on school fee</span><strong>{issue.data ? currency.format(Number(issue.data.gst_amount)) : 'Added on issue'}</strong></div>
                  <div className="payments-invoice-line"><span>Government licence fee <small>Non-taxable</small></span><strong>{currency.format(Number(issue.data?.govt_licence_fee_amount ?? licenceFee) || 0)}</strong></div>
                </div>
                {issue.data && <div className="payments-invoice-total"><span>Total payable</span><strong>{currency.format(Number(issue.data.total_amount))}</strong></div>}
                <p className="payments-invoice-footnote">Government fee is collected on behalf of the relevant authority.</p>
              </article>
            </div>
            {issue.error && <p className="payments-form-error" role="alert">{issue.error.message}</p>}
            {issue.data && <p className="payments-invoice-notice" role="status">Invoice {issue.data.invoice_number} issued. It now shows on the learner’s account.</p>}
            <footer className="payments-dialog-actions"><button type="button" className="payments-secondary-button" onClick={() => setInvoiceLearner(null)}>Close</button>{!issue.data && <button type="submit" className="payments-primary-button" disabled={issue.isPending || !(Number(schoolFee) + Number(licenceFee))}><ReceiptText size={15} /> Issue invoice</button>}</footer>
          </form>
        </div>
        </Can>
      )}
    </main>
  )
}

function SummaryCard({ icon, label, value, detail, tone }: { icon: ReactNode; label: string; value: string; detail: string; tone: string }) {
  return <article className={`payments-summary-card payments-summary-card--${tone}`}><span className="payments-summary-icon">{icon}</span><div><p>{label}</p><strong>{value}</strong><small>{detail}</small></div></article>
}

function ModeIcon({ mode }: { mode: PaymentMethod }) {
  if (mode === 'CASH') return <Banknote aria-hidden="true" size={14} />
  if (mode === 'CARD') return <CreditCard aria-hidden="true" size={14} />
  return <WalletCards aria-hidden="true" size={14} />
}

function DialogHeader({ eyebrow, title, subtitle, onClose }: { eyebrow: string; title: string; subtitle: string; onClose: () => void }) {
  return <header className="payments-dialog-header"><div><p className="payments-eyebrow">{eyebrow}</p><h2 id={title === 'Reverse via adjustment' ? 'refund-title' : title === 'GST invoice' ? 'invoice-title' : 'record-payment-title'}>{title}</h2><p>{subtitle}</p></div><button type="button" aria-label={`Close ${title}`} onClick={onClose}><X size={18} /></button></header>
}
