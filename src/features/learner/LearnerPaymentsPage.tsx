import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDownLeft,
  Banknote,
  Check,
  Clock3,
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
import type { MockPayment } from '@/mocks/types'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'
import '@/styles/learner-payments.css'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const modeLabels: Record<MockPayment['method'], string> = {
  UPI: 'UPI',
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
}

function prettyDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${date}T12:00:00`))
}

function paymentReference(payment: MockPayment) {
  return payment.id.replace('payment-', 'FG-REC-').toUpperCase()
}

function PaymentModeIcon({ mode }: { mode: MockPayment['method'] }) {
  if (mode === 'CASH') return <Banknote aria-hidden="true" size={15} />
  if (mode === 'BANK_TRANSFER') return <ArrowDownLeft aria-hidden="true" size={15} />
  return <WalletCards aria-hidden="true" size={15} />
}

export default function LearnerPaymentsPage() {
  const account = useLearnerPortalStore((state) => state.account)
  const activeRole = useRoleStore((state) => state.activeRole)
  const [receipt, setReceipt] = useState<MockPayment | null>(null)
  const [notice, setNotice] = useState('')
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['learner-payments', account?.learnerId],
    queryFn: async () => {
      const [learners, packages, payments] = await Promise.all([
        api.getLearners(),
        api.getPackages(),
        api.getPayments(),
      ])
      const learnerId = account && isLearnerAuthorized(account, account.learnerId) ? account.learnerId : ''
      return {
        learners: learners.filter((learner) => learner.id === learnerId),
        packages,
        payments: payments.filter((payment) => payment.learnerId === learnerId),
      }
    },
    staleTime: 30_000,
  })

  const learner = account && isLearnerAuthorized(account, account.learnerId)
    ? data?.learners.find((item) => item.id === account.learnerId)
    : undefined
  const course = data?.packages.find((item) => item.id === learner?.packageId)
  const payments = useMemo(
    () => (data?.payments ?? [])
      .filter((payment) => payment.learnerId === learner?.id)
      .sort((left, right) => `${right.date} ${right.id}`.localeCompare(`${left.date} ${left.id}`)),
    [data?.payments, learner?.id],
  )
  const paid = payments
    .filter((payment) => payment.status === 'PAID')
    .reduce((total, payment) => total + payment.amount, 0)
  const courseFee = course?.price ?? 0
  const balance = Math.max(courseFee - paid, 0)
  const paidProgress = courseFee > 0 ? Math.min((paid / courseFee) * 100, 100) : 0
  const receiptSchoolFee = receipt ? receipt.amount / 1.18 : 0
  const receiptGst = receipt ? receipt.amount - receiptSchoolFee : 0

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
          <span>{course?.name ?? 'Course details pending'} · {learner.name}</span>
        </div>
        <span className="learner-payments-secure"><LockKeyhole size={13} /> Secure account</span>
      </header>

      <section className="learner-payments-summary" aria-label="Course fee summary">
        <div className="learner-payments-summary-top">
          <span className="learner-payments-summary-icon"><ReceiptText size={19} /></span>
          <span className={`learner-payments-course-status${balance > 0 ? ' is-due' : ' is-clear'}`}>{balance > 0 ? 'BALANCE DUE' : 'ALL CLEAR'}</span>
        </div>
        <p>COURSE FEE</p>
        <h2>{currency.format(courseFee)}</h2>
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
        <button
          className="learner-payments-pay-button"
          disabled={balance <= 0}
          onClick={() => setNotice('UPI balance payment will be available in a future release. No payment has been initiated.')}
          type="button"
        >
          <CreditCard size={16} /> Pay balance <span>PHASE-2</span>
        </button>
        {notice && <p className="learner-payments-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')} type="button"><X size={14} /></button></p>}
      </section>

      <section className="learner-payments-history">
        <header>
          <div><h2>Payment history</h2><p>Receipts for completed payments are ready to view.</p></div>
          <span>{payments.length}</span>
        </header>
        {payments.length ? (
          <div className="learner-payments-list">
            {payments.map((payment) => (
              <article className="learner-payment-row" key={payment.id}>
                <span className={`learner-payment-icon learner-payment-icon--${payment.status.toLowerCase()}`}>
                  {payment.status === 'PAID' ? <Check size={17} /> : <Clock3 size={17} />}
                </span>
                <div className="learner-payment-copy">
                  <strong>{currency.format(payment.amount)}</strong>
                  <span><PaymentModeIcon mode={payment.method} />{modeLabels[payment.method]} · {prettyDate(payment.date)}</span>
                  <small>{paymentReference(payment)}</small>
                </div>
                <div className="learner-payment-row-actions">
                  <span className={`learner-payment-status learner-payment-status--${payment.status.toLowerCase()}`}>{payment.status === 'PAID' ? 'Paid' : payment.status === 'OVERDUE' ? 'Overdue' : 'Pending'}</span>
                  {payment.status === 'PAID' && (
                    <button aria-label={`View receipt ${paymentReference(payment)}`} onClick={() => setReceipt(payment)} type="button">
                      <FileText size={14} /> Receipt
                    </button>
                  )}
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

      {receipt && course && (
        <div className="learner-payments-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReceipt(null) }}>
          <section aria-labelledby="learner-receipt-title" aria-modal="true" className="learner-payments-receipt-dialog" role="dialog">
            <header className="learner-payments-receipt-dialog-header">
              <div><p>PAYMENT RECEIPT</p><h2 id="learner-receipt-title">Receipt details</h2></div>
              <button aria-label="Close receipt" onClick={() => setReceipt(null)} type="button"><X size={18} /></button>
            </header>
            <article className="learner-payments-invoice">
              <header className="learner-payments-invoice-brand">
                <span>FG</span>
                <div><strong>FirstGear Driving School</strong><small>GST TAX INVOICE · DEMO</small></div>
                <div className="learner-payments-invoice-number"><small>RECEIPT NO.</small><strong>{paymentReference(receipt)}</strong></div>
              </header>
              <div className="learner-payments-invoice-meta">
                <div><small>BILL TO</small><strong>{learner.name}</strong><span>{course.name}</span></div>
                <div><small>PAYMENT DATE</small><strong>{prettyDate(receipt.date)}</strong><span>{modeLabels[receipt.method]}</span></div>
              </div>
              <div className="learner-payments-invoice-lines">
                <div className="learner-payments-invoice-line learner-payments-invoice-line--head"><span>Description</span><span>Amount</span></div>
                <div className="learner-payments-invoice-line"><span>School fee <small>Driving course · demo amount before GST</small></span><strong>{currency.format(receiptSchoolFee)}</strong></div>
                <div className="learner-payments-invoice-line"><span>GST on school fee <small>18% demo breakdown</small></span><strong>{currency.format(receiptGst)}</strong></div>
                <div className="learner-payments-invoice-line"><span>Government licence fee <small>No tax · not recorded in demo ledger</small></span><strong>{currency.format(0)}</strong></div>
              </div>
              <div className="learner-payments-invoice-total"><span>Amount received</span><strong>{currency.format(receipt.amount)}</strong></div>
              <p className="learner-payments-invoice-note">The sample splits the recorded school-fee payment into a demo 18% GST amount. Government fees, if applicable, are separate and are not recorded here. This is not a statutory tax document.</p>
            </article>
            <footer className="learner-payments-receipt-actions">
              <button className="learner-payments-close-button" onClick={() => setReceipt(null)} type="button">Close</button>
              <button className="learner-payments-download-button" onClick={() => window.print()} type="button"><Download size={15} /> Download / print PDF</button>
            </footer>
          </section>
        </div>
      )}
    </main>
  )
}
