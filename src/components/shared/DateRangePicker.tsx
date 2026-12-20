import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { CalendarDays, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { addDays, prettyDate } from '@/lib/time'

interface DateRangePickerProps {
  startDate: string
  endDate: string
  /** The last day that can be chosen. The presets end on it. */
  max: string
  onChange: (range: { startDate: string; endDate: string }) => void
}

export function DateRangePicker({ startDate, endDate, max, onChange }: DateRangePickerProps) {
  const [open, setOpen] = useState(false)
  // The first click of a new range. The second click completes it.
  const [firstDay, setFirstDay] = useState<string | null>(null)

  function choose(start: string, end: string) {
    onChange(start <= end ? { startDate: start, endDate: end } : { startDate: end, endDate: start })
    setFirstDay(null)
    setOpen(false)
  }

  return (
    <Popover onOpenChange={(next) => { setOpen(next); setFirstDay(null) }} open={open}>
      <PopoverTrigger asChild>
        <Button className="h-10 rounded-xl border-border bg-popover font-semibold" variant="outline">
          <CalendarDays aria-hidden="true" />
          <span className="sr-only">Dates shown: </span>{prettyDate(startDate)} – {prettyDate(endDate)}
          <ChevronDown aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto max-w-[calc(100vw-2rem)] p-2">
        <div className="flex gap-1 border-b border-border p-1 pb-2">
          {[7, 30, 90].map((days) => {
            const start = addDays(max, 1 - days)
            const isActive = endDate === max && startDate === start
            return <Button aria-pressed={isActive} key={days} onClick={() => choose(start, max)} size="sm" variant={isActive ? 'default' : 'ghost'}>Last {days} days</Button>
          })}
        </div>
        <Calendar
          classNames={{ root: 'w-full' }}
          defaultMonth={parseISO(endDate)}
          disabled={{ after: parseISO(max) }}
          mode="range"
          onSelect={(_, day) => {
            const picked = format(day, 'yyyy-MM-dd')
            if (firstDay) choose(firstDay, picked)
            else setFirstDay(picked)
          }}
          selected={firstDay ? { from: parseISO(firstDay), to: undefined } : { from: parseISO(startDate), to: parseISO(endDate) }}
          weekStartsOn={1}
        />
        <p className="px-3 pb-2 text-xs text-muted-foreground">{firstDay ? 'Now choose the last day.' : 'Choose the first day, then the last day.'}</p>
      </PopoverContent>
    </Popover>
  )
}
