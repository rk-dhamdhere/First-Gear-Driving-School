import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Download,
  FileDown,
  Gauge,
  Check,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react'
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
import { Can } from '@/components/shared/Can'
import { PermissionDenied } from '@/components/shared/PermissionDenied'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import type { MockEnquiry, MockLearner, MockPackage, MockPayment, MockVehicle } from '@/mocks/types'
import '@/styles/owner-overview.css'
import '@/styles/owner-workspace.css'

type DateRange = { startDate: string; endDate: string }
type ExportFormat = 'CSV' | 'PDF'
type RevenuePoint = { date: string; label: string; revenue: number }
type CourseIncome = { id: string; name: string; income: number; share: number }
type DueRecord = { learnerId: string; learnerName: string; courseName: string; amount: number; status: 'OVERDUE' | 'PENDING' }

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const emptyPayments: MockPayment[] = []
const emptyLearners: MockLearner[] = []
const emptyPackages: MockPackage[] = []
const emptyEnquiries: MockEnquiry[] = []
const emptyVehicles: MockVehicle[] = []

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dateOffset(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number)
  const result = new Date(year, month - 1, day, 12)
  result.setDate(result.getDate() + days)
  return localDate(result)
}

function dateRangeDays(range: DateRange) {
  const [startYear, startMonth, startDay] = range.startDate.split('-').map(Number)
  const [endYear, endMonth, endDay] = range.endDate.split('-').map(Number)
  const start = new Date(startYear, startMonth - 1, startDay, 12)
  const end = new Date(endYear, endMonth - 1, endDay, 12)
  const count = Math.round((end.getTime() - start.getTime()) / 86_400_000)
  return Array.from({ length: Math.max(count + 1, 0) }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return localDate(date)
  })
}

function prettyDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${date}T12:00:00`))
}

function dateLabel(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' })
    .format(new Date(`${date}T12:00:00`))
}

function mondayOf(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  const monday = new Date(year, month - 1, day, 12)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return localDate(monday)
}

function csvCell(value: string | number) {
  return `"${String(value).replaceAll('"', '""')}"`
}

function conversionAt(index: number, enquiryDate: string) {
  if (index % 3 !== 0 && index !== 4) return null
  return dateOffset(enquiryDate, 2 + (index % 4))
}

function passAttempts(today: string) {
  return Array.from({ length: 12 }, (_, index) => ({
    date: dateOffset(today, -index * 7),
    passedFirstTry: index % 4 !== 0,
  }))
}

export default function OwnerOverviewPage() {
  const paymentsQuery = useQuery({ queryKey: ['owner-overview-payments'], queryFn: api.getPayments, staleTime: 30_000 })
  const learnersQuery = useQuery({ queryKey: ['owner-overview-learners'], queryFn: api.getLearners, staleTime: 30_000 })
  const packagesQuery = useQuery({ queryKey: ['owner-overview-packages'], queryFn: api.getPackages, staleTime: 30_000 })
  const enquiriesQuery = useQuery({ queryKey: ['owner-overview-enquiries'], queryFn: api.getEnquiries, staleTime: 30_000 })
  const lessonsQuery = useQuery({ queryKey: ['owner-overview-lessons'], queryFn: api.getCurrentWeekLessons, staleTime: 30_000 })
  const vehiclesQuery = useQuery({ queryKey: ['owner-overview-vehicles'], queryFn: api.getVehicles, staleTime: 30_000 })
  const todayQuery = useQuery({ queryKey: ['owner-overview-today'], queryFn: api.getToday, staleTime: 30_000 })

  const fallbackToday = localDate()
  const [range, setRange] = useState<DateRange>({
    startDate: dateOffset(fallbackToday, -29),
    endDate: fallbackToday,
  })
  const [rangePreset, setRangePreset] = useState<'7' | '30' | '90' | 'custom'>('30')
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null)
  const [exportRange, setExportRange] = useState<DateRange>(range)
  const [notice, setNotice] = useState('')

  const loading = paymentsQuery.isPending || learnersQuery.isPending || packagesQuery.isPending
    || enquiriesQuery.isPending || lessonsQuery.isPending || vehiclesQuery.isPending || todayQuery.isPending
  const failed = paymentsQuery.isError || learnersQuery.isError || packagesQuery.isError
    || enquiriesQuery.isError || lessonsQuery.isError || vehiclesQuery.isError || todayQuery.isError
  const error = paymentsQuery.error ?? learnersQuery.error ?? packagesQuery.error ?? enquiriesQuery.error
    ?? lessonsQuery.error ?? vehiclesQuery.error ?? todayQuery.error
  const payments = paymentsQuery.data ?? emptyPayments
  const learners = learnersQuery.data ?? emptyLearners
  const packages = packagesQuery.data ?? emptyPackages
  const enquiries = enquiriesQuery.data ?? emptyEnquiries
  const lessons = useLessonsWithStatus(lessonsQuery.data)
  const vehicles = vehiclesQuery.data ?? emptyVehicles
  const today = todayQuery.data ?? fallbackToday

  const learnersById = useMemo(() => new Map(learners.map((learner) => [learner.id, learner])), [learners])
  const packagesById = useMemo(() => new Map(packages.map((course) => [course.id, course])), [packages])
  const paidInRange = useMemo(() => payments.filter((payment) =>
    payment.status === 'PAID' && payment.date >= range.startDate && payment.date <= range.endDate), [payments, range])
  const revenueByDay = useMemo(() => {
    const totals = new Map<string, number>()
    for (const payment of paidInRange) totals.set(payment.date, (totals.get(payment.date) ?? 0) + payment.amount)
    return dateRangeDays(range).map((date): RevenuePoint => ({
      date,
      label: dateLabel(date),
      revenue: totals.get(date) ?? 0,
    }))
  }, [paidInRange, range])
  const dailyRevenue = paidInRange.filter((payment) => payment.date === range.endDate)
    .reduce((sum, payment) => sum + payment.amount, 0)
  const weekStart = [range.startDate, mondayOf(range.endDate)].sort().at(-1) ?? range.startDate
  const weeklyRevenue = paidInRange.filter((payment) => payment.date >= weekStart && payment.date <= range.endDate)
    .reduce((sum, payment) => sum + payment.amount, 0)
  const monthStart = `${range.endDate.slice(0, 7)}-01`
  const monthlyRevenue = paidInRange.filter((payment) => payment.date >= (monthStart > range.startDate ? monthStart : range.startDate) && payment.date <= range.endDate)
    .reduce((sum, payment) => sum + payment.amount, 0)
  const courseIncome = useMemo<CourseIncome[]>(() => {
    const totals = new Map<string, number>()
    for (const payment of paidInRange) {
      const courseId = learnersById.get(payment.learnerId)?.packageId ?? 'unknown'
      totals.set(courseId, (totals.get(courseId) ?? 0) + payment.amount)
    }
    const total = [...totals.values()].reduce((sum, amount) => sum + amount, 0)
    return packages.map((course) => ({
      id: course.id,
      name: course.name,
      income: totals.get(course.id) ?? 0,
      share: total ? (totals.get(course.id) ?? 0) / total * 100 : 0,
    })).filter((course) => course.income > 0).sort((left, right) => right.income - left.income)
  }, [learnersById, packages, paidInRange])
  const dueRecords = useMemo<DueRecord[]>(() => {
    const records = learners.filter((learner) => learner.status === 'ENROLLED').map((learner) => {
      const course = packagesById.get(learner.packageId)
      const paid = payments.filter((payment) => payment.learnerId === learner.id && payment.status === 'PAID')
        .reduce((sum, payment) => sum + payment.amount, 0)
      const balance = Math.max((course?.price ?? 0) - paid, 0)
      const dueStatus = payments.some((payment) => payment.learnerId === learner.id && payment.status === 'OVERDUE')
        ? 'OVERDUE' as const
        : 'PENDING' as const
      return {
        learnerId: learner.id,
        learnerName: learner.name,
        courseName: course?.name ?? 'Course not assigned',
        amount: balance,
        status: dueStatus,
      }
    })
    return records.filter((record) => record.amount > 0).sort((left, right) => right.amount - left.amount).slice(0, 5)
  }, [learners, packagesById, payments])
  const totalDues = useMemo(() => learners
    .filter((learner) => learner.status === 'ENROLLED')
    .reduce((total, learner) => {
      const course = packagesById.get(learner.packageId)
      const paid = payments.filter((payment) => payment.learnerId === learner.id && payment.status === 'PAID')
        .reduce((sum, payment) => sum + payment.amount, 0)
      return total + Math.max((course?.price ?? 0) - paid, 0)
    }, 0), [learners, packagesById, payments])
  const conversionRows = useMemo(() => enquiries.map((enquiry, index) => ({
    date: enquiry.receivedAt,
    convertedAt: conversionAt(index, enquiry.receivedAt),
  })).filter((row) => row.date >= range.startDate && row.date <= range.endDate), [enquiries, range])
  const conversions = conversionRows.filter((row) => row.convertedAt && row.convertedAt <= today).length
  const attempts = useMemo(() => passAttempts(today).filter((attempt) =>
    attempt.date >= range.startDate && attempt.date <= range.endDate), [range, today])
  const firstTryPasses = attempts.filter((attempt) => attempt.passedFirstTry).length
  const firstTryRate = attempts.length ? firstTryPasses / attempts.length * 100 : 0
  const costPerKm = useMemo(() => {
    const vehicleTypes = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.type]))
    const completed = lessons.filter((lesson) => lesson.status === 'COMPLETED' && lesson.date >= range.startDate && lesson.date <= range.endDate)
    const estimatedKm = completed.reduce((sum, lesson) => sum + (vehicleTypes.get(lesson.vehicleId) === 'SCOOTER' ? 9 : 22), 0)
    const estimatedOperatingCost = completed.reduce((sum, lesson) =>
      sum + (vehicleTypes.get(lesson.vehicleId) === 'SCOOTER' ? 40 : 240), 0)
    return estimatedKm ? estimatedOperatingCost / estimatedKm : 0
  }, [lessons, range, vehicles])
  const exportRows = payments.filter((payment) => payment.status === 'PAID'
    && payment.date >= exportRange.startDate && payment.date <= exportRange.endDate)
  const exportTotal = exportRows.reduce((sum, payment) => sum + payment.amount, 0)

  function applyPreset(preset: '7' | '30' | '90' | 'custom') {
    setRangePreset(preset)
    if (preset === 'custom') return
    setRange({ startDate: dateOffset(today, -(Number(preset) - 1)), endDate: today })
  }

  function updateRange(next: DateRange) {
    setRange(next)
    setRangePreset('custom')
  }

  function openExport(format: ExportFormat) {
    setExportFormat(format)
    setExportRange(range)
    setExportMenuOpen(false)
  }

  function exportReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!exportFormat || exportRange.startDate > exportRange.endDate) return
    if (exportFormat === 'CSV') {
      const rows = payments.filter((payment) => payment.status === 'PAID'
        && payment.date >= exportRange.startDate && payment.date <= exportRange.endDate)
      const headings = ['Date', 'Learner', 'Course', 'Amount (INR)', 'Reference']
      const lines = [
        headings.map(csvCell).join(','),
        ...rows.map((payment) => {
          const learner = learnersById.get(payment.learnerId)
          const course = learner ? packagesById.get(learner.packageId) : undefined
          return [payment.date, learner?.name ?? 'Unknown learner', course?.name ?? 'Course not assigned', payment.amount, payment.id]
            .map(csvCell).join(',')
        }),
      ]
      const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `firstgear-revenue-${exportRange.startDate}-to-${exportRange.endDate}.csv`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
      setNotice(`CSV export prepared for ${prettyDate(exportRange.startDate)} – ${prettyDate(exportRange.endDate)}. Export access is logged (demo).`)
      setExportFormat(null)
      return
    }
    setRange(exportRange)
    setRangePreset('custom')
    setNotice(`PDF report prepared for ${prettyDate(exportRange.startDate)} – ${prettyDate(exportRange.endDate)}. Export access is logged (demo).`)
    setExportFormat(null)
    window.setTimeout(() => window.print(), 150)
  }

  const pageState = (loading || failed) && <PageQueryState
    className="owner-overview-page"
    error={failed ? error ?? new Error('Owner analytics are unavailable.') : undefined}
    errorTitle="Could not load owner analytics"
    isPending={loading}
    loadingLabel="Loading owner analytics"
    onRetry={() => { void Promise.all([paymentsQuery.refetch(), learnersQuery.refetch(), packagesQuery.refetch(), enquiriesQuery.refetch(), lessonsQuery.refetch(), vehiclesQuery.refetch(), todayQuery.refetch()]) }}
  />
  if (pageState) return pageState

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
            <label>From<input type="date" aria-label="Date range from" max={range.endDate} value={range.startDate} onChange={(event) => updateRange({ ...range, startDate: event.target.value })} /></label>
            <span>to</span>
            <label>To<input type="date" aria-label="Date range to" min={range.startDate} max={today} value={range.endDate} onChange={(event) => updateRange({ ...range, endDate: event.target.value })} /></label>
          </div>
          <Can action="school.revenue.view"><div className="owner-export-wrap">
            <button type="button" className="owner-export-button" aria-expanded={exportMenuOpen} aria-haspopup="menu" onClick={() => setExportMenuOpen((open) => !open)}><Download size={15} /> Export <ChevronDown size={14} /></button>
            {exportMenuOpen && <div className="owner-export-menu" role="menu"><button type="button" role="menuitem" onClick={() => openExport('CSV')}><FileDown size={15} /><span>Export CSV<small>Revenue transactions</small></span></button><button type="button" role="menuitem" onClick={() => openExport('PDF')}><FileDown size={15} /><span>Export PDF<small>Analytics snapshot</small></span></button><p>Export access is logged (demo).</p></div>}
          </div></Can>
        </div>
      </header>

      {notice && <div className="owner-overview-notice" role="status"><CheckIcon /><span>{notice}</span><button aria-label="Dismiss update" type="button" onClick={() => setNotice('')}><X size={15} /></button></div>}

      <section className="owner-stat-row" aria-label="Owner metrics">
        <Can action="school.revenue.view" fallback={<div className="owner-stat-denied"><PermissionDenied description="Revenue summaries are restricted to owner accounts." title="Financial data restricted" /></div>}>
          <StatItem label="Revenue" value={currency.format(monthlyRevenue)} detail={`Month to ${prettyDate(range.endDate)}`} />
          <StatItem label="Collected" value={currency.format(dailyRevenue)} detail={`On ${prettyDate(range.endDate)}`} />
          <StatItem label="Pending dues" value={currency.format(totalDues)} detail="Outstanding learner balances" />
        </Can>
        <StatItem label="Enquiry conversion" value={`${conversions} of ${conversionRows.length}`} detail="Enquiries converted" />
        <StatItem label="First-try pass rate" value={`${firstTryPasses} of ${attempts.length}`} detail="First attempts passed" />
      </section>

      <Can action="school.revenue.view" fallback={<PermissionDenied description="Revenue summaries are restricted to owner accounts." title="Financial data restricted" />}>
      <section className="owner-revenue-cards" aria-label="Revenue summary" hidden>
        <RevenueCard label="Daily revenue" value={currency.format(dailyRevenue)} detail={prettyDate(range.endDate)} icon={<ArrowUpRight size={17} />} trend="positive" />
        <RevenueCard label="Weekly revenue" value={currency.format(weeklyRevenue)} detail={`Week to ${prettyDate(range.endDate)}`} icon={<TrendingUp size={17} />} trend="positive" />
        <RevenueCard label="Monthly revenue" value={currency.format(monthlyRevenue)} detail={`Month to ${prettyDate(range.endDate)}`} icon={<Wallet size={17} />} trend="neutral" />
      </section>

      <section className="owner-chart-grid">
        <article className="owner-chart-card owner-revenue-chart">
          <header className="owner-card-heading"><div><h2>Revenue</h2><p>Collected payments · {prettyDate(range.startDate)} – {prettyDate(range.endDate)}</p></div></header>
          <div className="owner-line-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={revenueByDay} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#E3E1DA" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#89958e', fontSize: 9 }} minTickGap={25} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#89958e', fontSize: 9 }} tickFormatter={(value: number) => value >= 1000 ? `₹${Math.round(value / 1000)}k` : `₹${value}`} width={48} />
                <Tooltip formatter={(value) => currency.format(Number(value))} labelFormatter={(label) => String(label)} contentStyle={{ border: '1px solid #e2e9e4', borderRadius: 8, fontSize: 10 }} />
                <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#18181A" strokeWidth={2} dot={false} activeDot={{ r: 4, fill: '#18181A', stroke: '#fff', strokeWidth: 2 }} />
                {revenueByDay.length > 0 && <ReferenceDot
                  x={revenueByDay[revenueByDay.length - 1].label}
                  y={revenueByDay[revenueByDay.length - 1].revenue}
                  r={3}
                  fill="#18181A"
                  stroke="#FFFFFF"
                  label={{ value: currency.format(revenueByDay[revenueByDay.length - 1].revenue), position: 'right', fill: '#18181A', fontSize: 12, fontWeight: 700 }}
                />}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {!paidInRange.length && <p className="owner-chart-empty">No collected payments in this date range.</p>}
        </article>
        <article className="owner-chart-card owner-course-bar-card">
          <header className="owner-card-heading"><div><h2>Course income</h2><p>Collected fees by package</p></div><span className="owner-course-selected">{courseIncome[0] ? `Highest income: ${courseIncome[0].name}` : ''}</span></header>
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
      </Can>

      <section className="owner-kpi-grid" aria-label="Business metrics" hidden>
        <MetricCard title="Pending dues" value={currency.format(totalDues)} detail="Outstanding across enrolled learners" icon={<Wallet size={17} />} tone="amber">
          <div className="owner-mini-indicator"><span>{dueRecords.length} learners in top dues table</span><ArrowDownRight size={14} /></div>
        </MetricCard>
        <MetricCard title="Enquiry conversion" value={`${conversionRows.length ? (conversions / conversionRows.length * 100).toFixed(0) : 0}%`} detail={`${conversions} / ${conversionRows.length} enquiries converted`} icon={<ArrowUpRight size={17} />} tone="green">
          <div className="owner-ratio-track"><i style={{ width: `${conversionRows.length ? conversions / conversionRows.length * 100 : 0}%` }} /></div>
        </MetricCard>
        <MetricCard title="First-try pass rate" value={`${firstTryRate.toFixed(0)}%`} detail={`${firstTryPasses} / ${attempts.length} first attempts passed`} icon={<TrendingUp size={17} />} tone="blue">
          <div className="owner-ratio-track owner-ratio-track--blue"><i style={{ width: `${firstTryRate}%` }} /></div>
        </MetricCard>
        <Can action="fleet.cost.view" fallback={<PermissionDenied description="Vehicle operating costs are restricted to owner accounts." title="Fleet cost data restricted" />}>
        <MetricCard title="Cost / km" value={currency.format(costPerKm)} detail="Estimated operating cost per lesson kilometre" icon={<Gauge size={17} />} tone="violet">
          <div className="owner-cost-detail">{lessons.filter((lesson) => lesson.status === 'COMPLETED' && lesson.date >= range.startDate && lesson.date <= range.endDate).length} completed lessons in range</div>
        </MetricCard>
        </Can>
      </section>

      <Can action="school.revenue.view" fallback={<PermissionDenied description="Learner balance summaries are restricted to owner accounts." title="Financial data restricted" />}>
      <section className="owner-dues-card">
        <header className="owner-card-heading"><div><h2>Pending dues</h2><p>Largest outstanding learner balances</p></div><a href="/officer/payments">Open payments</a></header>
        <div className="owner-dues-table-scroll">
          <table className="owner-dues-table"><thead><tr><th>Learner</th><th>Course</th><th>Outstanding</th><th>Status</th></tr></thead><tbody>
            {dueRecords.map((record) => <tr key={record.learnerId}><td><strong>{record.learnerName}</strong></td><td>{record.courseName}</td><td>{currency.format(record.amount)}</td><td><span className={`owner-due-status owner-due-status--${record.status.toLowerCase()}`}><i aria-hidden="true" />{record.status === 'OVERDUE' ? 'Overdue' : 'Pending'}</span></td></tr>)}
            {!dueRecords.length && <tr><td className="owner-table-empty" colSpan={4}>No pending learner balances.</td></tr>}
          </tbody></table>
        </div>
      </section>
      </Can>

      <Can action="school.revenue.view">{exportFormat && (
        <div className="owner-export-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setExportFormat(null) }}>
          <form className="owner-export-dialog" role="dialog" aria-modal="true" aria-labelledby="owner-export-title" onSubmit={exportReport}>
            <header><div><p className="owner-overview-eyebrow">REPORT EXPORT</p><h2 id="owner-export-title">Export {exportFormat}</h2><p>Choose the reporting period to include.</p></div><button type="button" aria-label="Close export dialog" onClick={() => setExportFormat(null)}><X size={18} /></button></header>
            <div className="owner-export-range">
              <label>From<input aria-label="Export from date" type="date" max={exportRange.endDate} value={exportRange.startDate} onChange={(event) => setExportRange((current) => ({ ...current, startDate: event.target.value }))} required /></label>
              <label>To<input aria-label="Export to date" type="date" min={exportRange.startDate} max={today} value={exportRange.endDate} onChange={(event) => setExportRange((current) => ({ ...current, endDate: event.target.value }))} required /></label>
            </div>
            <div className="owner-export-summary"><span>{exportRows.length} collected transactions</span><strong>{currency.format(exportTotal)}</strong></div>
            <p className="owner-export-audit"><span>i</span>Export access is logged for audit (demo).</p>
            {exportRange.startDate > exportRange.endDate && <p className="owner-export-error" role="alert">End date must be on or after the start date.</p>}
            <footer><button type="button" className="owner-export-cancel" onClick={() => setExportFormat(null)}>Cancel</button><button type="submit" className="owner-export-confirm"><Download size={15} />{exportFormat === 'CSV' ? 'Download CSV' : 'Print / save PDF'}</button></footer>
          </form>
        </div>
      )}</Can>
    </main>
  )
}

function RevenueCard({ label, value, detail, icon, trend }: { label: string; value: string; detail: string; icon: ReactNode; trend: 'positive' | 'neutral' }) {
  return <article className="owner-revenue-card"><span className={`owner-revenue-icon owner-revenue-icon--${trend}`}>{icon}</span><div><p>{label}</p><strong>{value}</strong><small>{detail}</small></div><span className={`owner-revenue-trend owner-revenue-trend--${trend}`}>{trend === 'positive' ? 'Collected' : 'Period total'}</span></article>
}

function StatItem({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <article className="owner-stat-item"><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>
}

function MetricCard({ title, value, detail, icon, tone, children }: { title: string; value: string; detail: string; icon: ReactNode; tone: string; children: ReactNode }) {
  return <article className={`owner-metric-card owner-metric-card--${tone}`}><div className="owner-metric-top"><span>{icon}</span><strong>{title}</strong></div><div className="owner-metric-value">{value}</div><p>{detail}</p>{children}</article>
}

function CheckIcon() {
  return <Check className="owner-notice-check" size={14} />
}
