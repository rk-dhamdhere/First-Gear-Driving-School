// Run with `npm test`.
import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, mondayOf, schoolDate, schoolTime, toInstant, weekday } from './time.ts'

test('school time does not depend on the browser or on UTC midnight', () => {
  assert.equal(schoolDate('2026-12-20T20:00:00Z'), '2026-12-21')
  assert.equal(schoolTime('2026-12-20T20:00:00Z'), '01:30')
  assert.equal(schoolTime('2026-12-20T18:30:00Z'), '00:00')
  assert.equal(new Date(toInstant('2026-12-21', '07:00')).toISOString(), '2026-12-21T01:30:00.000Z')
})

test('weeks start on Monday', () => {
  assert.equal(weekday('2026-12-20'), 7)
  assert.equal(weekday('2026-12-21'), 1)
  assert.equal(mondayOf('2026-12-20'), '2026-12-14')
  assert.equal(mondayOf('2026-12-21'), '2026-12-21')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
})
