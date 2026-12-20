/** The school runs on India time, whatever the browser is set to. */
const zone = { timeZone: 'Asia/Kolkata' } as const
const dateParts = new Intl.DateTimeFormat('en-CA', { ...zone, year: 'numeric', month: '2-digit', day: '2-digit' })
const timeParts = new Intl.DateTimeFormat('en-GB', { ...zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export const schoolDate = (at: string | Date = new Date()) => dateParts.format(new Date(at))
export const schoolTime = (at: string | Date) => timeParts.format(new Date(at))
export const toInstant = (date: string, time: string) => `${date}T${time}:00+05:30`

export function addDays(date: string, days: number) {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

/** 1 is Monday and 7 is Sunday, as the backend stores weekly off days. */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7
export const mondayOf = (date: string) => addDays(date, 1 - weekday(date))

/** Formats a school date (YYYY-MM-DD) or an instant. */
export function prettyDate(value: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Intl.DateTimeFormat('en-IN', { ...zone, ...options }).format(new Date(value.length === 10 ? toInstant(value, '12:00') : value))
}

export const prettyTime = (time: string) => prettyDate(toInstant('2000-01-01', time), { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()
export const prettyDateTime = (at: string) => `${prettyDate(at)}, ${prettyTime(schoolTime(at))}`
