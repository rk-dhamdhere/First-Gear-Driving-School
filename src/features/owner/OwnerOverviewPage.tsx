import { useState, type ReactNode } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, Check, Download, Gauge, TrendingUp, Wallet, X } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api } from '@/lib/api'
import { saveFile } from '@/lib/http'
import { addDays, prettyDate, schoolDate } from '@/lib/time'
import { PageQueryState } from '@/components/shared/PageQueryState'
import type { Rate } from '@/types/domain'
import '@/styles/owner-overview.css'

type DateRange = { startDate: string; endDate: string }

const chartColors = ['#177a58', '#e7a84c', '#5686a5', '#9477ae', '#db7666', '#7da587']
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const rateText = (rate: Rate) => rate.percent === null ? 'N/A' : `${Math.round(Number(rate.percent))}%`

export default function OwnerOverviewPage() {
  const today = schoolDate()
  const [range, setRange] = useState<DateRange>({ startDate: addDays(today, -29), endDate: today })
  const [rangePreset, setRangePreset] = useState<'7' | '30' | '90' | 'custom'>('30')
  const [notice, setNotice] = useState('')
  const isValid = Boolean(range.startDate && range.endDate) && range.startDate <= range.endDate && addDays(range.startDate, 365) >= range.endDate
  const overview = useQuery({
    queryKey: ['owner-overview', range],
    enabled: isValid,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const [kpis, trend, learners] = await Promise.all([
        api.getKpis(range.startDate, range.endDate), api.getDailyCollections(range.startDate, range.endDate), api.getLearnerRecords(),
      ])
      const totals = new Map(trend.map((row) => [row.period.slice(0, 10), Number(row.amount)]))
      const daily: { label: string; revenue: number }[] = []
      for (let date = range.startDate; date <= range.endDate; date = addDays(date, 1)) {
        daily.push({ label: prettyDate(date, { day: 'numeric', month: 'short' }), revenue: totals.get(date) ?? 0 })
      }
      return { kpis, daily, learners }
    },
  })
  const exportReport = useMutation({
    mutationFn: async (format: 'csv' | 'pdf') => saveFile(await api.exportKpis(format, range.startDate, range.endDate), `firstgear-kpis-${range.startDate}-to-${range.endDate}.${format}`),
    onSuccess: (_, format) => setNotice(`${format.toUpperCase()} report downloaded. The export is in the audit trail.`),
  })

  const { data } = overview
  if (!data) return <PageQueryState
    className="owner-overview-page"
    error={overview.error}
    errorTitle="Could not load owner analytics"
    isPending={overview.isPending}
    loadingLabel="Loading owner analytics"
    onRetry={() => { void overview.refetch() }}
  />

  const { selected, today: todayReport, this_week: week, this_month: month } = data.kpis
  const courseTotal = selected.courses.reduce((sum, course) => sum + Math.max(Number(course.net_collected), 0), 0)
  const courseIncome = selected.courses
    .map((course) => ({ id: course.package_id, name: course.name, income: Number(course.net_collected), share: courseTotal ? Number(course.net_collected) / courseTotal * 100 : 0 }))
    .filter((course) => course.income > 0).sort((left, right) => right.income - left.income)
  const dueRecords = data.learners.filter((learner) => Number(learner.billing?.due) > 0)
    .sort((left, right) => Number(right.billing?.due) - Number(left.billing?.due)).slice(0, 5)
  // Only vehicles with a known distance count, so cost and distance cover the same ones.
  const measured = selected.vehicles.filter((vehicle) => vehicle.distance_km)
  const distance = measured.reduce((sum, vehicle) => sum + (vehicle.distance_km ?? 0), 0)
  const cost = measured.reduce((sum, vehicle) => sum + Number(vehicle.running_cost), 0)
  const { enquiry_conversion: conversion, first_try_pass_rate: passRate } = selected

  function applyPreset(preset: typeof rangePreset) {
    setRangePreset(preset)
    if (preset !== 'custom') setRange({ startDate: addDays(today, 1 - Number(preset)), endDate: today })
  }

  function updateRange(next: Partial<DateRange>) {
    setRange({ ...range, ...next })
    setRangePreset('custom')
  }

  return (
    <main className="owner-overview-page">
      <header className="owner-overview-heading">
        <div><p className="owner-overview-eyebrow">OWNER WORKSPACE / ANALYTICS</p><h1>Overview</h1><p>Revenue, conversion, and fleet efficiency at a glance.</p></div>
        <div className="owner-overview-actions">{(['csv', 'pdf'] as const).map((format) => (
          <button type="button" className="owner-export-button" disabled={!isValid || exportReport.isPending} key={format} onClick={() => exportReport.mutate(format)}><Download size={15} /> {format.toUpperCase()}</button>
        ))}</div>
      </header>

      <section className="owner-filter-bar">
        <div className="owner-period-control" role="group" aria-label="Analytics date preset">
          {(['7', '30', '90', 'custom'] as const).map((preset) => <button key={preset} type="button" className={rangePreset === preset ? 'is-active' : ''} aria-pressed={rangePreset === preset} onClick={() => applyPreset(preset)}>{preset === 'custom' ? 'Custom' : `Last ${preset} days`}</button>)}
        </div>
        <div className="owner-date-range">
          <CalendarDays size={15} />
          <label>From<input type="date" aria-label="Date range from" max={range.endDate} value={range.startDate} onChange={(event) => updateRange({ startDate: event.target.value })} /></label>
          <span>to</span>
          <label>To<input type="date" aria-label="Date range to" min={range.startDate} max={today} value={range.endDate} onChange={(event) => updateRange({ endDate: event.target.value })} /></label>
        </div>
      </section>

      {!isValid && <p className="owner-export-error" role="alert">Choose a start date before the end date, at most one year apart.</p>}
      {(overview.error ?? exportReport.error) && <p className="owner-export-error" role="alert">{(overview.error ?? exportReport.error)?.message}</p>}
      {notice && <div className="owner-overview-notice" role="status"><Check className="owner-notice-check" size={14} /><span>{notice}</span><button aria-label="Dismiss update" type="button" onClick={() => setNotice('')}><X size={15} /></button></div>}

      <section className="owner-revenue-cards" aria-label="Revenue summary">
        <RevenueCard label="Today" value={currency.format(Number(todayReport.revenue.net_collected))} detail={prettyDate(today)} icon={<ArrowUpRight size={17} />} trend="positive" />
        <RevenueCard label="This week" value={currency.format(Number(week.revenue.net_collected))} detail={`Since ${prettyDate(week.start_date)}`} icon={<TrendingUp size={17} />} trend="positive" />
        <RevenueCard label="This month" value={currency.format(Number(month.revenue.net_collected))} detail={`Since ${prettyDate(month.start_date)}`} icon={<Wallet size={17} />} trend="neutral" />
      </section>

      <section className="owner-chart-grid">
        <article className="owner-chart-card owner-revenue-chart">
          <header className="owner-card-heading"><div><h2>Collections over time</h2><p>Payments taken, before refunds · {prettyDate(range.startDate)} – {prettyDate(range.endDate)}</p></div><span className="owner-chart-legend"><i /> Revenue</span></header>
          <div className="owner-line-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.daily} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#edf1ee" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#89958e', fontSize: 9 }} minTickGap={25} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#89958e', fontSize: 9 }} tickFormatter={(value: number) => value >= 1000 ? `₹${Math.round(value / 1000)}k` : `₹${value}`} width={48} />
                <Tooltip formatter={(value) => currency.format(Number(value))} labelFormatter={(label) => String(label)} contentStyle={{ border: '1px solid #e2e9e4', borderRadius: 8, fontSize: 10 }} />
                <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#18815b" strokeWidth={2.5} dot={false} activeDot={{ r: 4, fill: '#18815b', stroke: '#fff', strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {!data.daily.some((day) => day.revenue) && <p className="owner-chart-empty">No collected payments in this date range.</p>}
        </article>
        <article className="owner-chart-card owner-course-chart">
          <header className="owner-card-heading"><div><h2>Course-wise income</h2><p>Share of collections, after refunds</p></div></header>
          <div className="owner-donut-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={courseIncome} dataKey="income" nameKey="name" cx="50%" cy="50%" innerRadius={58} outerRadius={83} paddingAngle={3} stroke="none">
                  {courseIncome.map((course, index) => <Cell key={course.id} fill={chartColors[index % chartColors.length]} />)}
                </Pie>
                <Tooltip formatter={(value) => currency.format(Number(value))} contentStyle={{ border: '1px solid #e2e9e4', borderRadius: 8, fontSize: 10 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="owner-donut-center"><strong>{currency.format(courseIncome.reduce((sum, course) => sum + course.income, 0))}</strong><span>income</span></div>
          </div>
          <div className="owner-course-legend">{courseIncome.slice(0, 5).map((course, index) => <div key={course.id}><i style={{ backgroundColor: chartColors[index % chartColors.length] }} /><span>{course.name}</span><strong>{course.share.toFixed(0)}%</strong></div>)}</div>
          {!courseIncome.length && <p className="owner-chart-empty">No course income in this date range.</p>}
        </article>
        <article className="owner-chart-card owner-course-bar-card">
          <header className="owner-card-heading"><div><h2>Income by course</h2><p>Collections after refunds, by package</p></div></header>
          <div className="owner-bar-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={courseIncome} margin={{ top: 7, right: 10, left: 0, bottom: 2 }}>
                <CartesianGrid stroke="#edf1ee" vertical={false} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#7e8b83', fontSize: 8 }} interval={0} angle={-15} textAnchor="end" height={50} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#89958e', fontSize: 8 }} tickFormatter={(value: number) => value >= 1000 ? `₹${Math.round(value / 1000)}k` : `₹${value}`} width={45} />
                <Tooltip formatter={(value) => currency.format(Number(value))} contentStyle={{ border: '1px solid #e2e9e4', borderRadius: 8, fontSize: 10 }} />
                <Legend verticalAlign="top" height={24} iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 9, color: '#758179' }} />
                <Bar dataKey="income" name="Course income" fill="#418967" radius={[4, 4, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {!courseIncome.length && <p className="owner-chart-empty">No course income in this date range.</p>}
        </article>
      </section>


      <section className="owner-kpi-grid" aria-label="Business metrics">
        <MetricCard title="Pending dues" value={currency.format(Number(selected.revenue.outstanding))} detail={`Owed on ${prettyDate(selected.end_date)}`} icon={<Wallet size={17} />} tone="amber">
          <div className="owner-mini-indicator"><span>{currency.format(Number(selected.revenue.net_collected))} collected in range</span></div>
        </MetricCard>
        <MetricCard title="Enquiry conversion" value={rateText(conversion)} detail={`${conversion.numerator} of ${conversion.denominator} enquiries enrolled`} icon={<ArrowUpRight size={17} />} tone="green">
          <div className="owner-ratio-track"><i style={{ width: `${conversion.percent ?? 0}%` }} /></div>
        </MetricCard>
        <MetricCard title="First-try pass rate" value={rateText(passRate)} detail={`${passRate.numerator} of ${passRate.denominator} first RTO tests passed`} icon={<TrendingUp size={17} />} tone="blue">
          <div className="owner-ratio-track owner-ratio-track--blue"><i style={{ width: `${passRate.percent ?? 0}%` }} /></div>
        </MetricCard>
        <MetricCard title="Cost / km" value={distance ? `₹${(cost / distance).toFixed(2)}` : 'N/A'} detail={distance ? `${distance.toLocaleString('en-IN')} km from odometer readings` : 'No distance recorded in this range'} icon={<Gauge size={17} />} tone="violet">
          <div className="owner-cost-detail">{measured.length} of {selected.vehicles.length} vehicles with a distance</div>
        </MetricCard>
      </section>

      <section className="owner-dues-card">
        <header className="owner-card-heading"><div><h2>Top pending dues</h2><p>Largest learner balances right now</p></div><Link to="/officer/payments">Open payments</Link></header>
        <div className="owner-dues-table-scroll">
          <table className="owner-dues-table"><thead><tr><th>Learner</th><th>Course</th><th>Outstanding</th></tr></thead><tbody>
            {dueRecords.map((learner) => <tr key={learner.id}><td><strong>{learner.name}</strong></td><td>{learner.course?.name ?? 'Course no longer sold'}</td><td>{currency.format(Number(learner.billing?.due))}</td></tr>)}
            {!dueRecords.length && <tr><td className="owner-table-empty" colSpan={3}>No pending learner balances.</td></tr>}
          </tbody></table>
        </div>
      </section>
    </main>
  )
}

function RevenueCard({ label, value, detail, icon, trend }: { label: string; value: string; detail: string; icon: ReactNode; trend: 'positive' | 'neutral' }) {
  return <article className="owner-revenue-card"><span className={`owner-revenue-icon owner-revenue-icon--${trend}`}>{icon}</span><div><p>{label}</p><strong>{value}</strong><small>{detail}</small></div><span className={`owner-revenue-trend owner-revenue-trend--${trend}`}>{trend === 'positive' ? 'Collected' : 'Period total'}</span></article>
}

function MetricCard({ title, value, detail, icon, tone, children }: { title: string; value: string; detail: string; icon: ReactNode; tone: string; children: ReactNode }) {
  return <article className={`owner-metric-card owner-metric-card--${tone}`}><div className="owner-metric-top"><span>{icon}</span><strong>{title}</strong></div><div className="owner-metric-value">{value}</div><p>{detail}</p>{children}</article>
}
