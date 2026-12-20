import { CalendarDays } from 'lucide-react'

interface DateRangePickerProps {
  startDate: string
  endDate: string
  onChange: (range: { startDate: string; endDate: string }) => void
  className?: string
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  className = '',
}: DateRangePickerProps) {
  return (
    <div className={`flex flex-wrap items-end gap-3 ${className}`}>
      <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
        From
        <span className="relative">
          <CalendarDays aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="date"
            value={startDate}
            max={endDate || undefined}
            onChange={(event) => onChange({ startDate: event.target.value, endDate })}
            className="h-10 rounded-md border border-input bg-card pr-3 pl-9 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          />
        </span>
      </label>
      <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
        To
        <span className="relative">
          <CalendarDays aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(event) => onChange({ startDate, endDate: event.target.value })}
            className="h-10 rounded-md border border-input bg-card pr-3 pl-9 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          />
        </span>
      </label>
    </div>
  )
}
