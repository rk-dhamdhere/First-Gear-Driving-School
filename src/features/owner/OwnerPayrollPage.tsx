import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarDays, Check, ChevronDown, Clock3, Plus, RefreshCw, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { addDays, prettyDate, schoolDate } from '@/lib/time'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
const statusLabels = { DRAFT: 'Draft', APPROVED: 'Approved', PAID: 'Paid' }
const monthName = (date: string) => prettyDate(date, { month: 'long', year: 'numeric' })

export default function OwnerPayrollPage() {
  const query = useQuery({ queryKey: ['payroll-periods'], queryFn: api.getPayrollPeriods })
  const [month, setMonth] = useState(() => schoolDate().slice(0, 7))
  const [periodId, setPeriodId] = useState('')
  const [isConfirming, setIsConfirming] = useState(false)
  const run = useMutation({
    mutationFn: async (action: 'create' | 'generate' | 'approve') => {
      if (action === 'create') {
        const start = `${month}-01`
        // 31 days after the 1st is always in the next month.
        const period = await api.createPayrollPeriod(start, addDays(`${addDays(start, 31).slice(0, 7)}-01`, -1))
        setPeriodId(period.id)
        await api.generatePayroll(period.id)
      } else if (period) await (action === 'generate' ? api.generatePayroll(period.id) : api.approvePayroll(period.id))
    },
    onSettled: () => setIsConfirming(false),
  })

  if (!query.data) return <PageQueryState
    className="owner-payroll-page"
    error={query.error}
    errorTitle="Could not load payroll"
    isPending={query.isPending}
    loadingLabel="Loading payroll"
    onRetry={() => { void query.refetch() }}
  />

  const periods = query.data
  const period = periods.find((item) => item.id === periodId) ?? periods[0]
  const hours = period?.lines.reduce((sum, line) => sum + Number(line.teaching_hours), 0) ?? 0
  const isCreated = periods.some((item) => item.period_start.startsWith(month))

  return (
    <main className="owner-payroll-page">
      <header className="owner-payroll-heading">
        <div><p className="owner-payroll-eyebrow">OWNER WORKSPACE / PEOPLE</p><h1>Payroll</h1><p>Teaching time from lessons that were started and ended with a learner code.</p></div>
      </header>

      <section className="owner-payroll-toolbar">
        {period && <label><CalendarDays size={15} /><span>Payroll period</span><select aria-label="Payroll period" value={period.id} onChange={(event) => { setPeriodId(event.target.value); setIsConfirming(false) }}>{periods.map((item) => <option key={item.id} value={item.id}>{monthName(item.period_start)}</option>)}</select><ChevronDown size={14} /></label>}
        <form className="owner-payroll-finalize-wrap" onSubmit={(event) => { event.preventDefault(); run.mutate('create') }}>
          <label className="owner-payroll-month">New month <input type="month" required max={schoolDate().slice(0, 7)} value={month} onChange={(event) => setMonth(event.target.value)} /></label>
          <button type="submit" className="owner-payroll-finalize" disabled={run.isPending || isCreated}><Plus size={15} />{isCreated ? 'Already created' : 'Create payroll'}</button>
        </form>
      </section>
      {run.error && <p role="alert">{run.error.message}</p>}

      {!period ? <EmptyState description="Choose a month above and create its payroll." title="No payroll yet" /> : <>
        <div className="owner-payroll-summary">
          <article><span className="owner-payroll-summary-icon"><Wallet size={16} /></span><div><small>Total pay</small><strong>{currency.format(Number(period.total_compensation))}</strong><span>{prettyDate(period.period_start)} – {prettyDate(period.period_end)}</span></div></article>
          <article><span className="owner-payroll-summary-icon owner-payroll-summary-icon--blue"><Clock3 size={16} /></span><div><small>Teaching hours</small><strong>{hours.toFixed(1)} hrs</strong><span>{period.lines.length} instructors this period</span></div></article>
          <article className="is-reviewed"><span className="owner-payroll-summary-icon owner-payroll-summary-icon--amber"><Check size={16} /></span><div><small>Status</small><strong>{statusLabels[period.status]}</strong><span>{period.approved_at ? `Approved ${prettyDate(period.approved_at)}` : 'Not approved yet'}</span></div></article>
        </div>
        <section className="owner-payroll-table-card">
          <header className="owner-payroll-card-heading">
            <div><h2>Instructor payroll</h2><p>{monthName(period.period_start)}</p></div>
            {period.status === 'DRAFT' && <div className="owner-payroll-finalize-wrap">
              <button type="button" className="owner-invite-button" disabled={run.isPending} onClick={() => run.mutate('generate')}><RefreshCw size={15} />Add new lessons</button>
              {isConfirming
                ? <button type="button" className="owner-payroll-finalize" disabled={run.isPending} onClick={() => run.mutate('approve')}><Check size={15} />Approve {currency.format(Number(period.total_compensation))} for good</button>
                : <button type="button" className="owner-payroll-finalize" disabled={run.isPending || !period.lines.length} onClick={() => setIsConfirming(true)}><Check size={15} />Approve payroll</button>}
            </div>}
          </header>
          <div className="owner-payroll-table-scroll">
            <table className="owner-payroll-table">
              <thead><tr><th>Instructor</th><th>Lessons</th><th>Teaching</th><th>Pay</th></tr></thead>
              <tbody>
                {period.lines.map((line) => <tr key={line.instructor_id}><td><strong>{line.instructor_name}</strong></td><td>{line.completed_sessions}</td><td>{Number(line.teaching_hours).toFixed(1)} hrs</td><td><strong className="owner-payroll-total">{currency.format(Number(line.compensation))}</strong></td></tr>)}
                {!period.lines.length && <tr><td colSpan={4}>No lessons with both codes verified in this month.</td></tr>}
              </tbody>
              <tfoot><tr><td colSpan={3}>Period total</td><td>{currency.format(Number(period.total_compensation))}</td></tr></tfoot>
            </table>
          </div>
        </section>
      </>}
      <p className="owner-payroll-footnote">RTO duty, waiting time and overtime are not in payroll yet. Lessons started or ended by the office without a code are not paid automatically. Staff accounts and roles cannot be changed here.</p>
    </main>
  )
}
