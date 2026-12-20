import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CalendarDays, Check, Download, X } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceDot,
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
import '@/styles/owner-workspace.css'

type DateRange = { startDate: string; endDate: string }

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
  const courseIncome = selected.courses
    .map((course) => ({ id: course.package_id, name: course.name, income: Number(course.net_collected) }))
    .filter((course) => course.income > 0).sort((left, right) => right.income - left.income)
  const lastDay = data.daily.at(-1)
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
        <div><p className="owner-overview-eyebrow">OWNER WORKSPACE / ANALYTICS</p><h1>Overview</h1><p>Revenue, dues and learner outcomes.</p></div>
        <div className="owner-overview-actions">
        <div className="owner-period-control" role="group" aria-label="Analytics date preset">
          {(['7', '30', '90', 'custom'] as const).map((preset) => <button key={preset} type="button" className={rangePreset === preset ? 'is-active' : ''} aria-pressed={rangePreset === preset} onClick={() => applyPreset(preset)}>{preset === 'custom' ? 'Custom' : `Last ${preset} days`}</button>)}
        </div>
        <div className="owner-date-range">
          <CalendarDays size={15} />
          <label>From<input type="date" aria-label="Date range from" max={range.endDate} value={range.startDate} onChange={(event) => updateRange({ startDate: event.target.value })} /></label>
          <span>to</span>
          <label>To<input type="date" aria-label="Date range to" min={range.startDate} max={today} value={range.endDate} onChange={(event) => updateRange({ endDate: event.target.value })} /></label>
        </div>
          {(['csv', 'pdf'] as const).map((format) => (
          <button type="button" className="owner-export-button" disabled={!isValid || exportReport.isPending} key={format} onClick={() => exportReport.mutate(format)}><Download size={15} /> {format.toUpperCase()}</button>
        ))}
        </div>
      </header>

      {!isValid && <p className="owner-export-error" role="alert">Choose a start date before the end date, at most one year apart.</p>}
      {(overview.error ?? exportReport.error) && <p className="owner-export-error" role="alert">{(overview.error ?? exportReport.error)?.message}</p>}
      {notice && <div className="owner-overview-notice" role="status"><Check className="owner-notice-check" size={14} /><span>{notice}</span><button aria-label="Dismiss update" type="button" onClick={() => setNotice('')}><X size={15} /></button></div>}

      <section aria-label="Owner metrics" className="owner-stat-row">
        <StatItem label="Collected this month" value={currency.format(Number(month.revenue.net_collected))} detail={`Since ${prettyDate(month.start_date)}`} />
        <StatItem label="Collected today" value={currency.format(Number(todayReport.revenue.net_collected))} detail={`${currency.format(Number(week.revenue.net_collected))} this week`} />
        <StatItem label="Pending dues" value={currency.format(Number(selected.revenue.outstanding))} detail={`Owed on ${prettyDate(selected.end_date)}`} />
        <StatItem label="Enquiry conversion" value={rateText(conversion)} detail={`${conversion.numerator} of ${conversion.denominator} enquiries enrolled`} />
        <StatItem label="First-try pass rate" value={rateText(passRate)} detail={`${passRate.numerator} of ${passRate.denominator} first RTO tests passed`} />
        <StatItem label="Cost / km" value={distance ? `₹${(cost / distance).toFixed(2)}` : 'N/A'} detail={`${measured.length} of ${selected.vehicles.length} vehicles with a distance`} />
      </section>

      <section className="owner-chart-grid">
        <article className="owner-chart-card owner-revenue-chart">
          <header className="owner-card-heading"><div><h2>Revenue</h2><p>Payments taken, before refunds · {prettyDate(range.startDate)} – {prettyDate(range.endDate)}</p></div></header>
          <div className="owner-line-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.daily} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#E3E1DA" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#89958e', fontSize: 9 }} minTickGap={25} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#89958e', fontSize: 9 }} tickFormatter={(value: number) => value >= 1000 ? `₹${Math.round(value / 1000)}k` : `₹${value}`} width={48} />
                <Tooltip formatter={(value) => currency.format(Number(value))} labelFormatter={(label) => String(label)} contentStyle={{ border: '1px solid #e2e9e4', borderRadius: 8, fontSize: 10 }} />
                <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#18181A" strokeWidth={2} dot={false} activeDot={{ r: 4, fill: '#18181A', stroke: '#fff', strokeWidth: 2 }} />
                {lastDay && <ReferenceDot x={lastDay.label} y={lastDay.revenue} r={3} fill="#18181A" stroke="#FFFFFF" />}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {!data.daily.some((day) => day.revenue) && <p className="owner-chart-empty">No collected payments in this date range.</p>}
        </article>
        <article className="owner-chart-card owner-course-bar-card">
          <header className="owner-card-heading"><div><h2>Course income</h2><p>Collections after refunds, by package</p></div><span className="owner-course-selected">{courseIncome[0] && `Highest income: ${courseIncome[0].name}`}</span></header>
          <div className="owner-bar-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={courseIncome} margin={{ top: 7, right: 10, left: 0, bottom: 2 }}>
                <CartesianGrid stroke="#E3E1DA" vertical={false} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#7e8b83', fontSize: 8 }} interval={0} angle={-15} textAnchor="end" height={50} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#89958e', fontSize: 8 }} tickFormatter={(value: number) => value >= 1000 ? `₹${Math.round(value / 1000)}k` : `₹${value}`} width={45} />
                <Tooltip formatter={(value) => currency.format(Number(value))} contentStyle={{ border: '1px solid #e2e9e4', borderRadius: 8, fontSize: 10 }} />
                <Bar dataKey="income" name="Course income" fill="#18181A" maxBarSize={38}>
                  {courseIncome.map((course, index) => <Cell key={course.id} fill={index === 0 ? '#FFDD00' : '#18181A'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {!courseIncome.length && <p className="owner-chart-empty">No course income in this date range.</p>}
        </article>
      </section>

      <section className="owner-dues-card">
        <header className="owner-card-heading"><div><h2>Pending dues</h2><p>Largest learner balances right now</p></div><Link to="/officer/payments">Open payments</Link></header>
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

function StatItem({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <article className="owner-stat-item"><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>
}
