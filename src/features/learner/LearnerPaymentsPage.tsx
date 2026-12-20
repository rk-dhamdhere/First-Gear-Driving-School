import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Banknote,
  Check,
  CreditCard,
  Download,
  FileText,
  LockKeyhole,
  ReceiptText,
  WalletCards,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { canAccessAction, getAccessRole, isLearnerAuthorized } from '@/lib/permissions'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { prettyDate } from '@/lib/time'
import type { Invoice, Payment } from '@/types/domain'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'
import '@/styles/learner-payments.css'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

const modeLabels: Record<Payment['method'], string> = {
  UPI: 'UPI',
  CASH: 'Cash',
  CARD: 'Card',
}

const paymentReference = (payment: Payment) => payment.reference ?? payment.id.slice(0, 8).toUpperCase()
const netAmount = (payment: Payment) => payment.adjustments.reduce((sum, item) => sum + Number(item.amount), Number(payment.amount))

function PaymentModeIcon({ mode }: { mode: Payment['method'] }) {
  if (mode === 'CASH') return <Banknote aria-hidden="true" size={15} />
  if (mode === 'CARD') return <CreditCard aria-hidden="true" size={15} />
  return <WalletCards aria-hidden="true" size={15} />
}

export default function LearnerPaymentsPage() {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const [receipt, setReceipt] = useState<Payment | null>(null)
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['learner-payments', account?.learnerId],
    queryFn: async () => {
      const [learner, progress] = await Promise.all([api.getLearnerRecord(account?.learnerId ?? ''), api.getProgress(account?.learnerId ?? '')])
      return { learner, courseName: progress.package_name ?? 'No course yet' }
    },
    enabled: Boolean(account),
  })

  const learner = account && isLearnerAuthorized(account, account.learnerId) ? data?.learner : undefined
  const courseName = data?.courseName
  const payments = learner?.billing?.payments ?? []
  const invoices = learner?.billing?.invoices ?? []
  const paid = Number(learner?.billing?.received ?? 0)
  const balance = Number(learner?.billing?.due ?? 0)
  const billed = paid + balance
  const paidProgress = billed > 0 ? Math.min((paid / billed) * 100, 100) : 0

  function close() {
    setReceipt(null)
    setInvoice(null)
  }

  const pageState = (isPending || isError || !data) && <PageQueryState
    className="learner-payments-page"
    error={isError || !data ? error ?? new Error('Payment data is unavailable.') : undefined}
    errorTitle="Could not load your payments"
    isPending={isPending}
    loadingLabel="Loading your payments"
    onRetry={() => { void refetch() }}
  />
  if (pageState) return pageState
  if (!learner || !canAccessAction(getAccessRole(activeRole, account?.type), account?.type === 'parent' ? 'learner.authorizedProfile.view' : 'learner.ownProfile.view')) {
    return <main className="learner-payments-page"><PermissionDenied description="This account does not have an authorized learner profile for payment records." title="Permission denied" /></main>
  }

  return (
    <main className="learner-payments-page">
      <header className="learner-payments-heading">
        <div>
          <p>YOUR ACCOUNT</p>
          <h1>Payments</h1>
          <span>{courseName} · {learner.name}</span>
        </div>
        <span className="learner-payments-secure"><LockKeyhole size={13} /> Secure account</span>
      </header>

      <section className="learner-payments-summary" aria-label="Course fee summary">
        <div className="learner-payments-summary-top">
          <span className="learner-payments-summary-icon"><ReceiptText size={19} /></span>
          <span className={`learner-payments-course-status${balance > 0 ? ' is-due' : ' is-clear'}`}>{balance > 0 ? 'BALANCE DUE' : 'ALL CLEAR'}</span>
        </div>
        <p>TOTAL DUE SO FAR</p>
        <h2>{currency.format(billed)}</h2>
        <div className="learner-payments-balance">
          <div><span>Paid</span><strong>{currency.format(paid)}</strong></div>
          <div><span>Pending</span><strong>{currency.format(balance)}</strong></div>
        </div>
        <div
          aria-label={`Course fee ${Math.round(paidProgress)}% paid`}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={Math.round(paidProgress)}
          className="learner-payments-progress-track"
          role="progressbar"
        >
          <i style={{ width: `${paidProgress}%` }} />
        </div>
        <div className="learner-payments-progress-label"><span>{Math.round(paidProgress)}% paid</span><span>{currency.format(balance)} remaining</span></div>
        {balance > 0 && <p className="learner-payments-notice">Pay by cash, card or UPI at the FirstGear office. Your payment appears here once it is recorded.</p>}
      </section>

      <section className="learner-payments-history">
        <header>
          <div><h2>Payment history</h2><p>Every payment the office has recorded for you.</p></div>
          <span>{payments.length}</span>
        </header>
        {payments.length ? (
          <div className="learner-payments-list">
            {payments.map((payment) => (
              <article className="learner-payment-row" key={payment.id}>
                <span className="learner-payment-icon learner-payment-icon--paid"><Check size={17} /></span>
                <div className="learner-payment-copy">
                  <strong>{currency.format(netAmount(payment))}</strong>
                  <span><PaymentModeIcon mode={payment.method} />{modeLabels[payment.method]} · {prettyDate(payment.paid_at)}</span>
                  <small>{paymentReference(payment)}</small>
                </div>
                <div className="learner-payment-row-actions">
                  <span className="learner-payment-status learner-payment-status--paid">{payment.adjustments.length ? 'Adjusted' : 'Paid'}</span>
                  <button aria-label={`View receipt ${paymentReference(payment)}`} onClick={() => setReceipt(payment)} type="button">
                    <FileText size={14} /> Receipt
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="learner-payments-empty">
            <ReceiptText size={22} />
            <strong>No payments recorded yet</strong>
            <p>Your payment receipts will appear here after a payment is recorded.</p>
          </div>
        )}
      </section>

      {invoices.length > 0 && (
        <section className="learner-payments-history">
          <header><div><h2>Invoices</h2><p>GST invoices issued by the office.</p></div><span>{invoices.length}</span></header>
          <div className="learner-payments-list">
            {invoices.map((item) => (
              <article className="learner-payment-row" key={item.id}>
                <span className="learner-payment-icon learner-payment-icon--paid"><ReceiptText size={17} /></span>
                <div className="learner-payment-copy"><strong>{currency.format(Number(item.total_amount))}</strong><span>{prettyDate(item.issued_at)}</span><small>{item.invoice_number}</small></div>
                <div className="learner-payment-row-actions"><button aria-label={`View invoice ${item.invoice_number}`} onClick={() => setInvoice(item)} type="button"><FileText size={14} /> Invoice</button></div>
              </article>
            ))}
          </div>
        </section>
      )}

      {(receipt || invoice) && (
        <div className="learner-payments-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}>
          <section aria-labelledby="learner-receipt-title" aria-modal="true" className="learner-payments-receipt-dialog" role="dialog">
            <header className="learner-payments-receipt-dialog-header">
              <div><p>{receipt ? 'PAYMENT RECEIPT' : 'TAX INVOICE'}</p><h2 id="learner-receipt-title">{receipt ? 'Receipt' : 'Invoice'} details</h2></div>
              <button aria-label="Close" onClick={close} type="button"><X size={18} /></button>
            </header>
            <article className="learner-payments-invoice">
              <header className="learner-payments-invoice-brand">
                <span>FG</span>
                <div><strong>FirstGear Driving School</strong><small>{receipt ? 'PAYMENT RECEIPT' : 'GST TAX INVOICE'}</small></div>
                <div className="learner-payments-invoice-number"><small>{receipt ? 'RECEIPT NO.' : 'INVOICE NO.'}</small><strong>{receipt ? paymentReference(receipt) : invoice?.invoice_number}</strong></div>
              </header>
              <div className="learner-payments-invoice-meta">
                <div><small>BILL TO</small><strong>{learner.name}</strong><span>{courseName}</span></div>
                {receipt
                  ? <div><small>PAYMENT DATE</small><strong>{prettyDate(receipt.paid_at)}</strong><span>{modeLabels[receipt.method]}</span></div>
                  : invoice && <div><small>INVOICE DATE</small><strong>{prettyDate(invoice.issued_at)}</strong></div>}
              </div>
              <div className="learner-payments-invoice-lines">
                <div className="learner-payments-invoice-line learner-payments-invoice-line--head"><span>Description</span><span>Amount</span></div>
                {receipt && <div className="learner-payments-invoice-line"><span>Payment received</span><strong>{exact.format(Number(receipt.amount))}</strong></div>}
                {receipt?.adjustments.map((item) => <div className="learner-payments-invoice-line" key={item.id}><span>Adjustment <small>{item.reason}</small></span><strong>{exact.format(Number(item.amount))}</strong></div>)}
                {invoice && <>
                  <div className="learner-payments-invoice-line"><span>School fee <small>Before GST</small></span><strong>{exact.format(Number(invoice.school_fee_amount))}</strong></div>
                  <div className="learner-payments-invoice-line"><span>GST on school fee</span><strong>{exact.format(Number(invoice.gst_amount))}</strong></div>
                  <div className="learner-payments-invoice-line"><span>Government licence fee <small>No GST</small></span><strong>{exact.format(Number(invoice.govt_licence_fee_amount))}</strong></div>
                </>}
              </div>
              <div className="learner-payments-invoice-total"><span>{receipt ? 'Amount received' : 'Invoice total'}</span><strong>{exact.format(receipt ? netAmount(receipt) : Number(invoice?.total_amount))}</strong></div>
            </article>
            <footer className="learner-payments-receipt-actions">
              <button className="learner-payments-close-button" onClick={close} type="button">Close</button>
              <button className="learner-payments-download-button" onClick={() => window.print()} type="button"><Download size={15} /> Download / print PDF</button>
            </footer>
          </section>
        </div>
      )}
    </main>
  )
}
