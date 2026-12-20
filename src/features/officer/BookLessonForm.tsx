import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { ConflictBanner } from '@/components/shared/ConflictBanner'
import { api } from '@/lib/api'
import { ApiError, errorText } from '@/lib/http'
import { prettyDateTime, prettyTime, schoolDate, schoolTime } from '@/lib/time'
import type { LearnerRecord, PickupMode } from '@/types/domain'
import '@/styles/officer-learners.css'

export interface BookingSeed { date?: string; startAt?: string; vehicleId?: string; instructorId?: string; simulatorId?: string }

/** Books from the times the server says are free. The server checks again when it saves. */
export function BookLessonForm({ learner, seed = {}, onSimulator = false, onBooked, onCancel }: {
  learner: LearnerRecord
  seed?: BookingSeed
  onSimulator?: boolean
  onBooked: (message: string) => void
  onCancel: () => void
}) {
  const enrollmentId = learner.enrollment?.status === 'ACTIVE' ? learner.enrollment.id : null
  const canPickUp = learner.area !== 'Not recorded' && learner.enrollment?.includes_home_pickup !== false
  const [date, setDate] = useState(seed.date ?? schoolDate())
  const [pickup, setPickup] = useState<PickupMode>('SCHOOL')
  const [instructorId, setInstructorId] = useState(seed.instructorId ?? '')
  const [start, setStart] = useState(seed.startAt ?? '')
  const [extra, setExtra] = useState(false)
  const instructors = useQuery({ queryKey: ['instructors'], queryFn: api.getInstructors })
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: api.getVehicles })
  const simulators = useQuery({ queryKey: ['simulators'], queryFn: api.getSimulators, enabled: onSimulator })
  const slots = useQuery({
    queryKey: ['free-slots', learner.id, date, pickup, instructorId, seed.vehicleId, onSimulator],
    queryFn: () => api.getFreeSlots(learner.id, onSimulator
      ? { day: date, enrollment_id: enrollmentId, on_simulator: true }
      : { day: date, enrollment_id: enrollmentId, pickup_mode: pickup, instructor_id: instructorId || null, vehicle_id: seed.vehicleId }),
    enabled: Boolean(date) && (!onSimulator || Boolean(enrollmentId)),
  })
  const slot = slots.data?.find((item) => Date.parse(item.start_at) === Date.parse(start))
  const book = useMutation({
    mutationFn: () => onSimulator
      ? api.bookSimulator(learner.id, { enrollment_id: enrollmentId ?? '', simulator_id: slot?.simulator_id ?? '', start_at: start })
      : api.bookLesson(learner.id, {
        vehicle_id: slot?.vehicle_id ?? '', instructor_id: slot?.instructor_id ?? '', start_at: start,
        enrollment_id: enrollmentId, pickup_mode: pickup, extra,
      }),
    onSuccess: () => onBooked(`${onSimulator ? 'Simulator session' : 'Lesson'} booked for ${prettyDateTime(start)}.`),
  })
  const nameOf = (list: { id: string; name: string }[] | undefined, id: string | null) => list?.find((item) => item.id === id)?.name ?? ''
  const error = book.error ?? slots.error

  return (
    <form onSubmit={(event) => { event.preventDefault(); book.mutate() }}>
      {error && <ConflictBanner description={errorText(error)} title={error instanceof ApiError && error.status === 409 ? 'This time cannot be booked' : 'Could not book'} />}
      <div className="learner-action-form-row">
        <label>Date<input min={schoolDate()} onChange={(event) => { setDate(event.target.value); setStart('') }} required type="date" value={date} /></label>
        {!onSimulator && <label>Pick-up<select onChange={(event) => { setPickup(event.target.value as PickupMode); setStart('') }} value={pickup}><option value="SCHOOL">FirstGear school</option>{canPickUp && <option value="HOME">Home</option>}</select></label>}
      </div>
      {!onSimulator && <label>Instructor<select onChange={(event) => { setInstructorId(event.target.value); setStart('') }} value={instructorId}>
        <option value="">Any free instructor</option>
        {instructors.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      <label>Start time<select onChange={(event) => setStart(event.target.value)} required value={slot?.start_at ?? ''}>
        <option value="">{slots.isFetching ? 'Checking free times…' : slots.data?.length ? 'Choose a free time' : 'No free times on this day'}</option>
        {slots.data?.map((item) => <option key={item.start_at} value={item.start_at}>{[prettyTime(schoolTime(item.start_at)), ...(onSimulator ? [nameOf(simulators.data, item.simulator_id)] : [nameOf(instructors.data, item.instructor_id), nameOf(vehicles.data, item.vehicle_id)])].join(' · ')}</option>)}
      </select></label>
      {onSimulator && !enrollmentId && <p role="alert">Simulator sessions need an active course.</p>}
      {enrollmentId && !onSimulator && <label className="learner-action-check"><input checked={extra} onChange={(event) => setExtra(event.target.checked)} type="checkbox" /> Extra lesson, charged on top of the course</label>}
      <div className="learner-action-dialog-footer">
        <button className="learners-secondary-button" onClick={onCancel} type="button">Cancel</button>
        <button className="learners-primary-button" disabled={!slot || book.isPending} type="submit"><Plus aria-hidden="true" size={15} />{onSimulator ? 'Book session' : 'Book lesson'}</button>
      </div>
    </form>
  )
}
