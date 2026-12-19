import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDownLeft,
  Banknote,
  Check,
  CreditCard,
  Download,
  Plus,
  ReceiptText,
  Search,
  Undo2,
  WalletCards,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { Can } from '@/components/shared/Can'
import { ConflictBanner } from '@/components/shared/ConflictBanner'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { useAudit } from '@/hooks/useAudit'
import type { MockPayment } from '@/mocks/types'
import '@/styles/officer-payments.css'

type TenderMode = 'CASH' | 'CARD' | 'UPI' | 'BANK_TRANSFER'
type LedgerStatus = MockPayment['status'] | 'REFUNDED'
type LedgerEntry = {
  id: string
  learnerId: string
  packageId: string
  amount: number
  mode: TenderMode
  reference: string
  status: LedgerStatus
  date: string
  linkedPaymentId?: string
}
type Tender = { id: string; mode: TenderMode; amount: string }

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const modeLabels: Record<TenderMode, string> = { CASH: 'Cash', CARD: 'Card', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer' }

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function prettyDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${date}T12:00:00`))
}

function methodFromPayment(method: MockPayment['method']): TenderMode {
  if (method === 'CASH') return 'CASH'
  if (method === 'UPI') return 'UPI'
  return 'BANK_TRANSFER'
}

function referenceFor(id: string) {
  return id.replace('payment-', 'FG-')
}

export default function PaymentsPage() {
  const audit = useAudit()
  const paymentsQuery = useQuery({ queryKey: ['officer-payments'], queryFn: api.getPayments, staleTime: 30_000 })
  const learnersQuery = useQuery({ queryKey: ['officer-payments-learners'], queryFn: api.getLearners, staleTime: 30_000 })
  const packagesQuery = useQuery({ queryKey: ['officer-payments-packages'], queryFn: api.getPackages, staleTime: 30_000 })
  const todayQuery = useQuery({ queryKey: ['officer-payments-today'], queryFn: api.getToday, staleTime: 30_000 })
  const [entries, setEntries] = useState<LedgerEntry[] | null>(null)
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [refundEntry, setRefundEntry] = useState<LedgerEntry | null>(null)
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [selectedLearnerId, setSelectedLearnerId] = useState('')
  const [tenders, setTenders] = useState<Tender[]>([{ id: 'tender-1', mode: 'UPI', amount: '' }])
  const [paymentReference, setPaymentReference] = useState('')
  const [refundAmount, setRefundAmount] = useState('')
  const [invoiceLearnerId, setInvoiceLearnerId] = useState('')
  const [schoolFee, setSchoolFee] = useState('')
  const [licenceFee, setLicenceFee] = useState('0')
  const [taxRate, setTaxRate] = useState('18')
  const [invoiceNotice, setInvoiceNotice] = useState('')
  const [conflict, setConflict] = useState<{ title: string; description: string } | null>(null)

  const sourcePayments = paymentsQuery.data
  const learners = learnersQuery.data
  const packages = packagesQuery.data
  const today = todayQuery.data
  const ledger = useMemo<LedgerEntry[] | null>(() => {
    if (!sourcePayments || !learners) return null
    if (entries) return entries
    return sourcePayments.map((payment) => ({
      id: payment.id,
      learnerId: payment.learnerId,
      packageId: learners.find((learner) => learner.id === payment.learnerId)?.packageId ?? '',
      amount: payment.amount,
      mode: methodFromPayment(payment.method),
      reference: referenceFor(payment.id),
      status: payment.status,
      date: payment.date,
    }))
  }, [entries, learners, sourcePayments])

  const learnerRecords = useMemo(() => {
    if (!learners || !packages || !ledger) return []
    return learners
      .filter((learner) => learner.status === 'ENROLLED')
      .map((learner) => {
        const course = packages.find((item) => item.id === learner.packageId)
        const paid = ledger
          .filter((entry) => entry.learnerId === learner.id && entry.status === 'PAID')
          .reduce((sum, entry) => sum + entry.amount, 0)
        const refunds = ledger
          .filter((entry) => entry.learnerId === learner.id && entry.status === 'REFUNDED')
          .reduce((sum, entry) => sum + entry.amount, 0)
        return {
          ...learner,
          courseName: course?.name ?? 'Course not assigned',
          coursePrice: course?.price ?? 0,
          balance: Math.max((course?.price ?? 0) - paid + refunds, 0),
        }
      })
  }, [learners, packages, ledger])

  const learnerById = useMemo(() => new Map(learners?.map((learner) => [learner.id, learner]) ?? []), [learners])
  const packageById = useMemo(() => new Map(packages?.map((course) => [course.id, course]) ?? []), [packages])
  const filteredEntries = useMemo(() => {
    if (!ledger) return []
    const term = search.trim().toLowerCase()
    return [...ledger]
      .sort((left, right) => right.date.localeCompare(left.date) || right.id.localeCompare(left.id))
      .filter((entry) => {
        const learner = learnerById.get(entry.learnerId)
        const course = packageById.get(entry.packageId)
        return !term || `${learner?.name ?? ''} ${course?.name ?? ''} ${entry.reference} ${entry.status}`.toLowerCase().includes(term)
      })
  }, [ledger, learnerById, packageById, search])

  const collectedToday = ledger?.reduce((sum, entry) => {
    if (entry.date !== today) return sum
    return sum + (entry.status === 'PAID' ? entry.amount : entry.status === 'REFUNDED' ? -entry.amount : 0)
  }, 0) ?? 0
  const pendingDues = learnerRecords.reduce((sum, learner) => sum + learner.balance, 0)
  const totalRefunds = ledger?.filter((entry) => entry.status === 'REFUNDED').reduce((sum, entry) => sum + entry.amount, 0) ?? 0
  const selectedLearner = learnerRecords.find((learner) => learner.id === selectedLearnerId)
  const tenderTotal = tenders.reduce((sum, tender) => sum + (Number(tender.amount) || 0), 0)
  const remainingBalance = Math.max((selectedLearner?.balance ?? 0) - tenderTotal, 0)
  const refundRemaining = refundEntry && ledger
    ? Math.max(refundEntry.amount - ledger
      .filter((entry) => entry.status === 'REFUNDED' && entry.linkedPaymentId === refundEntry.id)
      .reduce((sum, entry) => sum + entry.amount, 0), 0)
    : 0
  const invoiceLearner = learnerRecords.find((learner) => learner.id === invoiceLearnerId) ?? learnerRecords[0]
  const invoiceTaxable = Math.max(Number(schoolFee) || 0, 0)
  const invoiceLicenceFee = Math.max(Number(licenceFee) || 0, 0)
  const invoiceTax = invoiceTaxable * Math.max(Number(taxRate) || 0, 0) / 100

  function openPaymentDialog() {
    const first = learnerRecords.find((learner) => learner.balance > 0) ?? learnerRecords[0]
    setSelectedLearnerId(first?.id ?? '')
    setTenders([{ id: `tender-${Date.now()}`, mode: 'UPI', amount: '' }])
    setPaymentReference('')
    setPaymentOpen(true)
  }

  function recordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedLearner || tenderTotal <= 0 || tenderTotal > selectedLearner.balance) return
    const reference = paymentReference.trim() || `FG-${Date.now().toString().slice(-8)}`
    const newEntries = tenders
      .filter((tender) => Number(tender.amount) > 0)
      .map((tender, index): LedgerEntry => ({
        id: `payment-${Date.now()}-${index}`,
        learnerId: selectedLearner.id,
        packageId: selectedLearner.packageId,
        amount: Number(tender.amount),
        mode: tender.mode,
        reference: tenders.length > 1 ? `${reference}-${index + 1}` : reference,
        status: 'PAID',
        date: today ?? localDate(),
      }))
    const duplicateReference = newEntries.find((entry) =>
      ledger?.some((existing) => existing.reference.toLowerCase() === entry.reference.toLowerCase()),
    )
    if (duplicateReference) {
      setConflict({
        title: '409 · Duplicate payment reference',
        description: `Reference ${duplicateReference.reference} is already recorded. Use a unique reference before retrying.`,
      })
      return
    }
    setEntries((current) => [...(current ?? ledger ?? []), ...newEntries])
    newEntries.forEach((entry) => audit({
      action: 'Payment recorded',
      entityType: 'payment',
      entityId: entry.id,
      entityLabel: `${selectedLearner.name} · ${entry.reference}`,
      relatedEntityIds: [selectedLearner.id],
      before: null,
      after: { amount: entry.amount, mode: entry.mode, status: entry.status, date: entry.date },
      reason: 'Payment recorded by officer.',
    }))
    setNotice(`${currency.format(tenderTotal)} payment recorded for ${selectedLearner.name}.`)
    setPaymentOpen(false)
  }

  function recordRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amount = Number(refundAmount)
    if (!refundEntry || amount <= 0 || amount > refundRemaining) return
    const adjustmentId = `refund-${Date.now()}`
    const adjustmentReference = `ADJ-${Date.now().toString().slice(-8)}`
    setEntries((current) => [...(current ?? ledger ?? []), {
      id: adjustmentId,
      learnerId: refundEntry.learnerId,
      packageId: refundEntry.packageId,
      amount,
      mode: refundEntry.mode,
      reference: adjustmentReference,
      status: 'REFUNDED',
      date: today ?? localDate(),
      linkedPaymentId: refundEntry.id,
    }])
    audit({
      action: 'Payment correction · refund adjustment',
      entityType: 'payment',
      entityId: refundEntry.id,
      entityLabel: `${learnerById.get(refundEntry.learnerId)?.name ?? 'Learner'} · ${refundEntry.reference}`,
      relatedEntityIds: [refundEntry.learnerId],
      before: { refundedAmount: refundEntry.amount - refundRemaining, paymentStatus: 'PAID' },
      after: { adjustmentReference, refundAmount: amount, linkedTo: refundEntry.reference },
      reason: 'Refund recorded as a linked adjustment; original payment retained.',
    })
    setNotice(`Refund adjustment of ${currency.format(amount)} linked to ${refundEntry.reference}.`)
    setRefundEntry(null)
    setRefundAmount('')
  }

  function openInvoice() {
    const learner = learnerRecords[0]
    setInvoiceLearnerId(learner?.id ?? '')
    setSchoolFee(String(learner?.coursePrice ?? 0))
    setLicenceFee('0')
    setTaxRate('18')
    setInvoiceNotice('')
    setInvoiceOpen(true)
  }

  const isPending = paymentsQuery.isPending || learnersQuery.isPending || packagesQuery.isPending || todayQuery.isPending
  const isError = paymentsQuery.isError || learnersQuery.isError || packagesQuery.isError || todayQuery.isError || !ledger
  const queryError = paymentsQuery.error ?? learnersQuery.error ?? packagesQuery.error ?? todayQuery.error
  const pageState = (isPending || isError) && <PageQueryState
    className="officer-payments-page"
    error={isError ? queryError ?? new Error('Payment data is unavailable.') : undefined}
    errorTitle="Could not load payments"
    isPending={isPending}
    loadingLabel="Loading payment register"
    onRetry={() => { void Promise.all([paymentsQuery.refetch(), learnersQuery.refetch(), packagesQuery.refetch(), todayQuery.refetch()]) }}
  />
  if (pageState) return pageState
  if (!ledger) return <PageQueryState className="officer-payments-page" error={queryError ?? new Error('Payment data is unavailable.')} errorTitle="Could not load payments" isPending={false} loadingLabel="Loading payment register" onRetry={() => { void Promise.all([paymentsQuery.refetch(), learnersQuery.refetch(), packagesQuery.refetch(), todayQuery.refetch()]) }} />

  return (
    <main className="officer-payments-page">
      <header className="payments-heading">
        <div>
          <p className="payments-eyebrow">OFFICER WORKSPACE / FINANCE</p>
          <h1>Payments</h1>
          <p>Collections, learner balances, refunds, and GST invoices.</p>
        </div>
        <div className="payments-heading-actions">
          <Can action="payment.invoice.gst.view"><button type="button" className="payments-secondary-button" onClick={openInvoice}><ReceiptText size={15} /> Generate invoice</button></Can>
          <Can action="payment.record"><button type="button" className="payments-primary-button" onClick={openPaymentDialog}><Plus size={16} /> Record payment</button></Can>
        </div>
      </header>

      {notice && <div className="payments-notice" role="status"><Check size={16} /><span>{notice}</span><button aria-label="Dismiss update" type="button" onClick={() => setNotice('')}><X size={15} /></button></div>}
      {conflict && !paymentOpen && <ConflictBanner actionLabel="Dismiss" description={conflict.description} onAction={() => setConflict(null)} title={conflict.title} />}

      <section className="payments-summary" aria-label="Payment summary">
        <SummaryCard icon={<ArrowDownLeft size={17} />} label="Collected today" value={currency.format(collectedToday)} detail={today ? prettyDate(today) : 'Today'} tone="green" />
        <SummaryCard icon={<WalletCards size={17} />} label="Pending dues" value={currency.format(pendingDues)} detail={`${learnerRecords.filter((learner) => learner.balance > 0).length} learners with a balance`} tone="amber" />
        <SummaryCard icon={<Undo2 size={17} />} label="Refunds" value={currency.format(totalRefunds)} detail="Linked adjustments · all time" tone="blue" />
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
              {filteredEntries.map((entry) => {
                const learner = learnerById.get(entry.learnerId)
                const course = packageById.get(entry.packageId)
                const linked = entry.status === 'REFUNDED' ? ledger.find((candidate) => candidate.id === entry.linkedPaymentId) : undefined
                const remainingRefund = entry.status === 'PAID'
                  ? Math.max(entry.amount - ledger.filter((candidate) => candidate.status === 'REFUNDED' && candidate.linkedPaymentId === entry.id).reduce((sum, candidate) => sum + candidate.amount, 0), 0)
                  : 0
                return (
                  <tr key={entry.id} className={entry.status === 'REFUNDED' ? 'is-adjustment' : ''}>
                    <td><strong>{learner?.name ?? 'Unknown learner'}</strong>{linked && <small>Adjustment for {linked.reference}</small>}</td>
                    <td>{course?.name ?? 'Course not assigned'}</td>
                    <td className={entry.status === 'REFUNDED' ? 'payments-negative-amount' : ''}>{entry.status === 'REFUNDED' ? '−' : ''}{currency.format(entry.amount)}</td>
                    <td><span className="payments-mode"><ModeIcon mode={entry.mode} />{modeLabels[entry.mode]}</span></td>
                    <td className="payments-reference">{entry.reference}</td>
                    <td>{prettyDate(entry.date)}</td>
                    <td><span className={`payments-status payments-status--${entry.status.toLowerCase()}`}>{entry.status === 'REFUNDED' ? 'Refund adjustment' : entry.status.toLowerCase()}</span></td>
                    <td>{remainingRefund > 0
                      ? <Can action="payment.reverseViaAdjustment"><button className="payments-row-action" type="button" onClick={() => { setRefundEntry(entry); setRefundAmount(String(remainingRefund)) }}>Reverse via adjustment</button></Can>
                      : entry.status === 'REFUNDED' ? <span className="payments-linked-label">Linked</span> : <span className="payments-no-action">—</span>}</td>
                  </tr>
                )
              })}
              {!filteredEntries.length && <tr><td className="payments-empty" colSpan={8}>No matching payment entries.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {paymentOpen && (
        <Can action="payment.record">
        <div className="payments-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentOpen(false) }}>
          <form className="payments-dialog" role="dialog" aria-modal="true" aria-labelledby="record-payment-title" onSubmit={recordPayment}>
            <DialogHeader eyebrow="NEW COLLECTION" title="Record payment" subtitle="Record a full, partial, or split-tender payment." onClose={() => setPaymentOpen(false)} />
            {conflict && <ConflictBanner actionLabel="Dismiss" description={conflict.description} onAction={() => setConflict(null)} title={conflict.title} />}
            <label className="payments-field">Learner
              <select required value={selectedLearnerId} onChange={(event) => setSelectedLearnerId(event.target.value)}>
                {learnerRecords.map((learner) => <option key={learner.id} value={learner.id}>{learner.name} · {learner.courseName}</option>)}
              </select>
            </label>
            <div className="payments-balance-preview">
              <span>Current balance</span><strong>{currency.format(selectedLearner?.balance ?? 0)}</strong>
              <small>After this payment: {currency.format(remainingBalance)}</small>
            </div>
            <div className="payments-tenders-header"><strong>Payment split</strong><button type="button" className="payments-add-tender" onClick={() => setTenders((current) => [...current, { id: `tender-${Date.now()}`, mode: 'CASH', amount: '' }])}><Plus size={13} /> Add tender</button></div>
            <div className="payments-tender-list">
              {tenders.map((tender, index) => (
                <div className="payments-tender-row" key={tender.id}>
                  <label className="payments-field">Mode
                    <select value={tender.mode} onChange={(event) => setTenders((current) => current.map((item) => item.id === tender.id ? { ...item, mode: event.target.value as TenderMode } : item))}>
                      <option value="CASH">Cash</option><option value="CARD">Card</option><option value="UPI">UPI</option>
                    </select>
                  </label>
                  <label className="payments-field">Amount
                    <input type="number" min="1" step="1" required value={tender.amount} placeholder="₹ amount" onChange={(event) => setTenders((current) => current.map((item) => item.id === tender.id ? { ...item, amount: event.target.value } : item))} />
                  </label>
                  {tenders.length > 1 && <button className="payments-remove-tender" type="button" aria-label={`Remove tender ${index + 1}`} onClick={() => setTenders((current) => current.filter((item) => item.id !== tender.id))}><X size={15} /></button>}
                </div>
              ))}
            </div>
            <label className="payments-field">Reference <span className="payments-optional">Optional · auto-generated if blank</span>
              <input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Receipt or transaction reference" />
            </label>
            {tenderTotal > (selectedLearner?.balance ?? 0) && <p className="payments-form-error" role="alert">Total exceeds the learner’s outstanding balance.</p>}
            <footer className="payments-dialog-actions"><button type="button" className="payments-secondary-button" onClick={() => setPaymentOpen(false)}>Cancel</button><button type="submit" className="payments-primary-button" disabled={!selectedLearner || tenderTotal <= 0 || tenderTotal > selectedLearner.balance}><Check size={15} /> Save payment · {currency.format(tenderTotal)}</button></footer>
          </form>
        </div>
        </Can>
      )}

      {refundEntry && (
        <Can action="payment.reverseViaAdjustment">
        <div className="payments-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setRefundEntry(null) }}>
          <form className="payments-dialog payments-dialog--compact" role="dialog" aria-modal="true" aria-labelledby="refund-title" onSubmit={recordRefund}>
            <DialogHeader eyebrow="LINKED ADJUSTMENT" title="Reverse via adjustment" subtitle={`New adjustment linked to ${refundEntry.reference}. Original payment remains unchanged in the ledger.`} onClose={() => setRefundEntry(null)} />
            <div className="payments-linked-source"><Undo2 size={16} /><div><strong>{learnerById.get(refundEntry.learnerId)?.name}</strong><span>Original {currency.format(refundEntry.amount)} · {modeLabels[refundEntry.mode]}</span></div></div>
            <label className="payments-field">Refund amount
              <input type="number" min="1" max={refundRemaining} step="1" required value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} />
            </label>
            <p className="payments-refund-limit">Available to refund: {currency.format(refundRemaining)}</p>
            <footer className="payments-dialog-actions"><button type="button" className="payments-secondary-button" onClick={() => setRefundEntry(null)}>Cancel</button><button type="submit" className="payments-primary-button payments-refund-submit" disabled={!Number(refundAmount) || Number(refundAmount) > refundRemaining}><Undo2 size={15} /> Create adjustment</button></footer>
          </form>
        </div>
        </Can>
      )}

      {invoiceOpen && invoiceLearner && (
        <Can action="payment.invoice.gst.view">
        <div className="payments-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setInvoiceOpen(false) }}>
          <section className="payments-dialog payments-invoice-dialog" role="dialog" aria-modal="true" aria-labelledby="invoice-title">
            <DialogHeader eyebrow="TAX INVOICE · LIVE PREVIEW" title="GST invoice" subtitle="School fee is taxable; government licence fee is shown separately with no tax." onClose={() => setInvoiceOpen(false)} />
            <div className="payments-invoice-layout">
              <div className="payments-invoice-controls">
                <label className="payments-field">Learner
                  <select value={invoiceLearner?.id ?? ''} onChange={(event) => {
                    const learner = learnerRecords.find((item) => item.id === event.target.value)
                    setInvoiceLearnerId(event.target.value)
                    setSchoolFee(String(learner?.coursePrice ?? 0))
                  }}>
                    {learnerRecords.map((learner) => <option key={learner.id} value={learner.id}>{learner.name}</option>)}
                  </select>
                </label>
                <label className="payments-field">School fee
                  <input type="number" min="0" step="1" value={schoolFee} onChange={(event) => setSchoolFee(event.target.value)} />
                </label>
                <label className="payments-field">Government licence fee
                  <input type="number" min="0" step="1" value={licenceFee} onChange={(event) => setLicenceFee(event.target.value)} />
                </label>
                <label className="payments-field">GST rate on school fee (%)
                  <input type="number" min="0" max="100" step="0.1" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} />
                </label>
              </div>
              <article className="payments-invoice-preview" aria-label="Invoice live preview">
                <div className="payments-invoice-brand"><span>FG</span><div><strong>FirstGear Driving School</strong><small>TAX INVOICE · DEMO</small></div></div>
                <div className="payments-invoice-number"><span>INVOICE</span><strong>FG-INV-{(invoiceLearner.id.slice(-3) || '000').toUpperCase()}-{(today ?? '').replaceAll('-', '')}</strong></div>
                <div className="payments-invoice-customer"><small>BILL TO</small><strong>{invoiceLearner.name}</strong><span>{packageById.get(invoiceLearner.packageId)?.name ?? invoiceLearner.courseName}</span></div>
                <div className="payments-invoice-lines">
                  <div className="payments-invoice-line payments-invoice-line--head"><span>Description</span><span>Amount</span></div>
                  <div className="payments-invoice-line"><span>School fee <small>GST {Number(taxRate) || 0}%</small></span><strong>{currency.format(invoiceTaxable)}</strong></div>
                  <div className="payments-invoice-line"><span>GST on school fee</span><strong>{currency.format(invoiceTax)}</strong></div>
                  <div className="payments-invoice-line"><span>Government licence fee <small>Non-taxable</small></span><strong>{currency.format(invoiceLicenceFee)}</strong></div>
                </div>
                <div className="payments-invoice-total"><span>Total payable</span><strong>{currency.format(invoiceTaxable + invoiceTax + invoiceLicenceFee)}</strong></div>
                <p className="payments-invoice-footnote">Government fee is collected on behalf of the relevant authority.</p>
              </article>
            </div>
            {invoiceNotice && <p className="payments-invoice-notice" role="status">{invoiceNotice}</p>}
            <footer className="payments-dialog-actions"><button type="button" className="payments-secondary-button" onClick={() => setInvoiceOpen(false)}>Close</button><button type="button" className="payments-primary-button" onClick={() => setInvoiceNotice(`PDF preview prepared for ${invoiceLearner.name} (mock download).`)}><Download size={15} /> Download PDF</button></footer>
          </section>
        </div>
        </Can>
      )}
    </main>
  )
}

function SummaryCard({ icon, label, value, detail, tone }: { icon: ReactNode; label: string; value: string; detail: string; tone: string }) {
  return <article className={`payments-summary-card payments-summary-card--${tone}`}><span className="payments-summary-icon">{icon}</span><div><p>{label}</p><strong>{value}</strong><small>{detail}</small></div></article>
}

function ModeIcon({ mode }: { mode: TenderMode }) {
  if (mode === 'CASH') return <Banknote aria-hidden="true" size={14} />
  if (mode === 'CARD') return <CreditCard aria-hidden="true" size={14} />
  if (mode === 'BANK_TRANSFER') return <ArrowDownLeft aria-hidden="true" size={14} />
  return <WalletCards aria-hidden="true" size={14} />
}

function DialogHeader({ eyebrow, title, subtitle, onClose }: { eyebrow: string; title: string; subtitle: string; onClose: () => void }) {
  return <header className="payments-dialog-header"><div><p className="payments-eyebrow">{eyebrow}</p><h2 id={title === 'Reverse via adjustment' ? 'refund-title' : title === 'GST invoice' ? 'invoice-title' : 'record-payment-title'}>{title}</h2><p>{subtitle}</p></div><button type="button" aria-label={`Close ${title}`} onClick={onClose}><X size={18} /></button></header>
}
