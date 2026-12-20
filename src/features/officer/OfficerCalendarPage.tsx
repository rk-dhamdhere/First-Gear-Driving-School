import { useId, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import FullCalendar from '@fullcalendar/react'
import resourceTimeGridPlugin from '@fullcalendar/resource-timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import type { EventInput } from '@fullcalendar/core'
import {
  Bike,
  CalendarDays,
  CalendarRange,
  Car,
  ChevronLeft,
  ChevronRight,
  Check,
  Clock3,
  MapPin,
  MonitorPlay,
  Pencil,
  Plus,
  RotateCw,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useAudit } from '@/hooks/useAudit'
import { PageHeader } from '@/components/shared/PageHeader'
import { LessonStatusBadge } from '@/components/shared/LessonStatusBadge'
import { PhaseTwoChip } from '@/components/shared/PhaseTwoChip'
import { applyLessonStatusOverrides, getValidLessonTransitions, type LessonStatusEvent } from '@/lib/lessonStatus'
import { useLessonsWithStatus } from '@/hooks/useLessonsWithStatus'
import { useLessonStatusStore } from '@/stores/lessonStatusStore'
import type { LessonStatus, MockInstructor, MockLearner, MockLesson, MockPackage, MockVehicle, VehicleType } from '@/mocks/types'
import { ConflictBanner } from '@/components/shared/ConflictBanner'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'
import { useLearnerBookingStore } from '@/stores/learnerBookingStore'
import '@/styles/officer-calendar.css'
import '@/styles/officer-screens.css'

type ResourceMode = 'vehicles' | 'instructors' | 'simulators'
type DrivingResourceMode = Exclude<ResourceMode, 'simulators'>
type PickupType = 'home' | 'school'
type CalendarLesson = {
  id: string
  learnerId: string
  learnerName: string
  vehicleId: string
  instructorId: string
  date: string
  start: string
  durationMinutes: number
  bufferMinutes: number
  pickup: PickupType
  status: MockLesson['status']
  isConflictFixture?: boolean
}
type Placement = { start: string; vehicleId: string; instructorId: string }
type BookingSeed = { date: string; time: string; resourceId?: string; vehicleId?: string; instructorId?: string }
type ConflictInfo = { title: string; description: string }
type ShiftInterval = { start: string; end: string }
type ShiftDay = { off: boolean; shifts: ShiftInterval[] }
type RtoDutyBlock = { id: string; date: string; instructorId: string; vehicleIds: string[]; learnerIds: string[] }
type SimulatorConfig = { id: string; name: string; durationMinutes: number; availabilityStart: string; availabilityEnd: string }
type SimulatorAttendance = 'Booked' | 'Attended' | 'Missed'
type SimulatorSession = {
  id: string
  learnerId: string
  learnerName: string
  simulatorId: string
  date: string
  start: string
  durationMinutes: number
  sessionNumber: number
  totalSessions: number
  attendance: SimulatorAttendance
  supervisionRequired: boolean
  instructorId?: string
}
type SimulatorBookingSeed = {
  date: string
  time: string
  simulatorId?: string
  learnerId?: string
  instructorId?: string
  supervisionRequired?: boolean
  sessionNumber?: number
}
type SimulatorConflict = ConflictInfo & {
  simulatorContext?: { date: string; learnerId: string; sessionNumber: number; supervisionRequired: boolean }
}

const todayISO = () => formatDate(new Date())
const pad = (value: number) => String(value).padStart(2, '0')
const simulatorPackageIds = ['car-learner', 'car-licence']
const initialSimulators: SimulatorConfig[] = [
  { id: 'simulator-01', name: 'Simulator 1', durationMinutes: 30, availabilityStart: '06:00', availabilityEnd: '20:00' },
  { id: 'simulator-02', name: 'Simulator 2', durationMinutes: 45, availabilityStart: '08:00', availabilityEnd: '20:00' },
  { id: 'simulator-03', name: 'Simulator 3', durationMinutes: 60, availabilityStart: '06:00', availabilityEnd: '18:00' },
]

function formatDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function dateTime(date: string, time: string) {
  return `${date}T${time.length === 5 ? `${time}:00` : time}`
}

function addMinutes(value: string, minutes: number) {
  const date = new Date(value)
  date.setMinutes(date.getMinutes() + minutes)
  return `${formatDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`
}

function datePart(value: string) {
  return value.slice(0, 10)
}

function timePart(value: string) {
  return value.slice(11, 16)
}

function minutesOfDay(value: string) {
  const [hours, minutes] = timePart(value).split(':').map(Number)
  return hours * 60 + minutes
}

function overlaps(startA: string, endA: string, startB: string, endB: string) {
  return new Date(startA).getTime() < new Date(endB).getTime()
    && new Date(endA).getTime() > new Date(startB).getTime()
}

function durationFor(learner: MockLearner | undefined, vehicle: MockVehicle | undefined, packages: MockPackage[]) {
  const course = packages.find((item) => item.id === learner?.packageId)
  if (course?.name.toLowerCase().includes('refresher')) return 60
  return vehicle?.type === 'SCOOTER' ? 30 : 45
}

function formatClock(value: string) {
  return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}

function startOfWeek(date: string) {
  const monday = new Date(`${date}T12:00:00`)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return formatDate(monday)
}

function getWeekDates(weekStart: string) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${weekStart}T12:00:00`)
    date.setDate(date.getDate() + index)
    return formatDate(date)
  })
}

function defaultShiftDay(instructorIndex: number, weekdayIndex: number): ShiftDay {
  const daysOff = [instructorIndex % 7, (instructorIndex + 3) % 7]
  if (daysOff.includes(weekdayIndex)) return { off: true, shifts: [] }
  const templates: ShiftInterval[][] = [
    [{ start: '06:00', end: '14:00' }],
    [{ start: '08:00', end: '12:00' }, { start: '16:00', end: '20:00' }],
    [{ start: '07:00', end: '11:00' }, { start: '15:00', end: '19:00' }],
    [{ start: '10:00', end: '18:00' }],
    [{ start: '06:00', end: '10:00' }, { start: '14:00', end: '18:00' }],
  ]
  return { off: false, shifts: templates[instructorIndex % templates.length] }
}

function getDemoSimulatorSessions(
  learners: MockLearner[],
  simulators: SimulatorConfig[],
  selectedDate: string,
): SimulatorSession[] {
  if (selectedDate !== todayISO() || !simulators.length) return []
  const eligible = learners.filter((learner) =>
    simulatorPackageIds.includes(learner.packageId)
    && (learner.status === 'ENROLLED' || learner.status === 'TRIAL'),
  )
  const times = ['08:00', '10:00', '14:00', '16:00']
  const attendance: SimulatorAttendance[] = ['Attended', 'Missed', 'Booked', 'Booked']
  return eligible.slice(0, 4).map((learner, index) => {
    const simulator = simulators[index % simulators.length]
    return {
      id: `simulator-demo-${learner.id}`,
      learnerId: learner.id,
      learnerName: learner.name,
      simulatorId: simulator.id,
      date: selectedDate,
      start: dateTime(selectedDate, times[index]),
      durationMinutes: simulator.durationMinutes,
      sessionNumber: index + 1,
      totalSessions: 4,
      attendance: attendance[index],
      supervisionRequired: index === 1,
      instructorId: index === 1 ? 'instructor-03' : undefined,
    }
  })
}

function simulatorCalendarEvents(
  date: string,
  simulators: SimulatorConfig[],
  sessions: SimulatorSession[],
): EventInput[] {
  const availabilityEvents = simulators.flatMap((simulator) => {
    const events: EventInput[] = [{
      id: `simulator-available-${simulator.id}-${date}`,
      title: 'Available',
      start: dateTime(date, simulator.availabilityStart),
      end: dateTime(date, simulator.availabilityEnd),
      resourceId: simulator.id,
      display: 'background',
      classNames: ['calendar-event--simulator-available'],
      editable: false,
      extendedProps: { kind: 'simulator-availability' },
    }]
    if (simulator.availabilityStart > '06:00') {
      events.push({
        id: `simulator-unavailable-am-${simulator.id}-${date}`,
        title: 'Unavailable',
        start: dateTime(date, '06:00'),
        end: dateTime(date, simulator.availabilityStart),
        resourceId: simulator.id,
        display: 'background',
        classNames: ['calendar-event--simulator-unavailable'],
        editable: false,
        extendedProps: { kind: 'simulator-unavailable' },
      })
    }
    if (simulator.availabilityEnd < '20:00') {
      events.push({
        id: `simulator-unavailable-pm-${simulator.id}-${date}`,
        title: 'Unavailable',
        start: dateTime(date, simulator.availabilityEnd),
        end: dateTime(date, '20:00'),
        resourceId: simulator.id,
        display: 'background',
        classNames: ['calendar-event--simulator-unavailable'],
        editable: false,
        extendedProps: { kind: 'simulator-unavailable' },
      })
    }
    return events
  })
  const sessionEvents: EventInput[] = sessions.filter((session) => session.date === date).map((session) => ({
    id: session.id,
    title: session.learnerName,
    start: session.start,
    end: addMinutes(session.start, session.durationMinutes),
    resourceId: session.simulatorId,
    editable: false,
    classNames: [`calendar-event--simulator-${session.attendance.toLowerCase()}`],
    extendedProps: {
      kind: 'simulator-session',
      learnerId: session.learnerId,
      sessionNumber: session.sessionNumber,
      totalSessions: session.totalSessions,
      attendance: session.attendance,
      supervisionRequired: session.supervisionRequired,
    },
  }))
  return [...availabilityEvents, ...sessionEvents]
}

function getLessons(
  lessons: MockLesson[],
  learners: MockLearner[],
  vehicles: MockVehicle[],
  packages: MockPackage[],
  overrides: Record<string, Placement>,
  additions: CalendarLesson[],
  selectedDate: string,
): CalendarLesson[] {
  const rows: CalendarLesson[] = lessons.map((lesson, index) => {
    const placement = overrides[lesson.id]
    const vehicleId = placement?.vehicleId ?? lesson.vehicleId
    const learner = learners.find((item) => item.id === lesson.learnerId)
    const vehicle = vehicles.find((item) => item.id === vehicleId)
    const start = placement?.start ?? dateTime(lesson.date, lesson.startTime)
    return {
      id: lesson.id,
      learnerId: lesson.learnerId,
      learnerName: learner?.name ?? 'Learner',
      vehicleId,
      instructorId: placement?.instructorId ?? lesson.instructorId,
      date: datePart(start),
      start,
      durationMinutes: durationFor(learner, vehicle, packages),
      bufferMinutes: vehicle?.type === 'SCOOTER' ? 15 : 30,
      pickup: index % 2 === 0 ? 'home' : 'school',
      status: lesson.status,
    }
  })

  const conflictLearner = learners.find((item) => item.id === 'learner-011')
  if (conflictLearner && selectedDate === todayISO()) {
    rows.push({
      id: 'fixture-car7-0700',
      learnerId: conflictLearner.id,
      learnerName: conflictLearner.name,
      vehicleId: 'car-07',
      instructorId: 'instructor-02',
      date: selectedDate,
      start: dateTime(selectedDate, '07:00'),
      durationMinutes: 45,
      bufferMinutes: 30,
      pickup: 'home',
      status: 'BOOKED',
      isConflictFixture: true,
    })
  }

  return [...rows, ...additions]
    .map((lesson) => {
      const placement = overrides[lesson.id]
      if (!placement || lesson.isConflictFixture) return lesson
      return {
        ...lesson,
        start: placement.start,
        date: datePart(placement.start),
        vehicleId: placement.vehicleId,
        instructorId: placement.instructorId,
      }
    })
}

function getResourceId(lesson: CalendarLesson, mode: DrivingResourceMode) {
  return mode === 'vehicles' ? lesson.vehicleId : lesson.instructorId
}

function lessonEvents(lessons: CalendarLesson[], mode: DrivingResourceMode, vehicles: MockVehicle[]): EventInput[] {
  return lessons.flatMap((lesson) => {
    const end = addMinutes(lesson.start, lesson.durationMinutes)
    const vehicle = vehicles.find((item) => item.id === lesson.vehicleId)
    const lessonEvent: EventInput = {
      id: lesson.id,
      title: lesson.learnerName,
      start: lesson.start,
      end,
      resourceId: getResourceId(lesson, mode),
      editable: !lesson.isConflictFixture && lesson.status === 'BOOKED',
      classNames: [
        vehicle ? `calendar-event--vehicle-${vehicle.type.toLowerCase()}` : '',
        `calendar-event--${lesson.pickup}`,
        `calendar-event--status-${lesson.status.toLowerCase()}`,
        ...(lesson.isConflictFixture ? ['calendar-event--fixture'] : []),
      ].filter(Boolean),
      extendedProps: { kind: 'lesson', lessonId: lesson.id, pickup: lesson.pickup, status: lesson.status },
    }
    const bufferEvent: EventInput = {
      id: `${lesson.id}-buffer`,
      title: `${lesson.bufferMinutes} min turnaround`,
      start: end,
      end: addMinutes(end, lesson.bufferMinutes),
      resourceId: getResourceId(lesson, mode),
      editable: false,
      classNames: ['calendar-event--buffer'],
      extendedProps: { kind: 'buffer', lessonId: lesson.id },
    }
    return lesson.status === 'CANCELLED' || lesson.status === 'NO_SHOW'
      ? [lessonEvent]
      : [lessonEvent, bufferEvent]
  })
}

function buildBlockingEvents(
  date: string,
  mode: DrivingResourceMode,
  vehicles: MockVehicle[],
  rtoBlocks: RtoDutyBlock[],
): EventInput[] {
  const rtoResourceId = mode === 'vehicles' ? 'car-07' : 'instructor-01'
  const blocks: EventInput[] = [{
    id: `rto-duty-${mode}-${date}`,
    title: 'RTO Duty',
    start: dateTime(date, '11:00'),
    end: dateTime(date, '12:30'),
    resourceId: rtoResourceId,
    editable: false,
    classNames: ['calendar-event--rto'],
    extendedProps: { kind: 'rto-duty' },
  }]

  if (mode === 'vehicles') {
    vehicles.filter((vehicle) => vehicle.status === 'MAINTENANCE').forEach((vehicle) => {
      blocks.push({
        id: `maintenance-${vehicle.id}-${date}`,
        title: 'Maintenance',
        start: dateTime(date, '12:00'),
        end: dateTime(date, '16:00'),
        resourceId: vehicle.id,
        editable: false,
        classNames: ['calendar-event--maintenance'],
        extendedProps: { kind: 'maintenance' },
      })
    })
  }
  rtoBlocks.filter((block) => block.date === date).forEach((block) => {
    const resourceIds = mode === 'vehicles' ? block.vehicleIds : [block.instructorId]
    resourceIds.forEach((resourceId) => {
      blocks.push({
        id: `${block.id}-${resourceId}`,
        title: `RTO Duty · ${block.learnerIds.length} learners`,
        start: dateTime(date, '11:00'),
        end: dateTime(date, '12:30'),
        resourceId,
        editable: false,
        classNames: ['calendar-event--rto'],
        extendedProps: { kind: 'rto-duty', blockId: block.id, learnerCount: block.learnerIds.length },
      })
    })
  })
  return blocks
}

function findConflict(
  candidate: CalendarLesson,
  lessons: CalendarLesson[],
  vehicles: MockVehicle[],
  instructors: MockInstructor[],
  excludedId?: string,
  rtoBlocks: RtoDutyBlock[] = [],
) {
  const start = candidate.start
  const end = addMinutes(start, candidate.durationMinutes + candidate.bufferMinutes)
  const sameDay = lessons.filter((lesson) => lesson.id !== excludedId
    && lesson.date === candidate.date
    && lesson.status !== 'CANCELLED'
    && lesson.status !== 'NO_SHOW')
  for (const other of sameDay) {
    if (other.vehicleId !== candidate.vehicleId && other.instructorId !== candidate.instructorId) continue
    const otherEnd = addMinutes(other.start, other.durationMinutes + other.bufferMinutes)
    if (!overlaps(start, end, other.start, otherEnd)) continue
    const candidateVehicle = vehicles.find((vehicle) => vehicle.id === candidate.vehicleId)
    const resourceName = other.vehicleId === candidate.vehicleId
      ? `${candidateVehicle?.type === 'SCOOTER' ? 'Scooter' : 'Car'} ${candidate.vehicleId.split('-')[1]}`
      : instructors.find((instructor) => instructor.id === candidate.instructorId)?.name ?? 'Instructor'
    return {
      title: other.isConflictFixture && candidate.vehicleId === 'car-07'
        ? '409 – Car 7 already booked 7:00–7:45'
        : '409 – Scheduling conflict',
      description: `${resourceName} is already assigned during this lesson or its turnaround buffer.`,
    }
  }

  if (candidate.date === datePart(start)) {
    const rtoStart = dateTime(candidate.date, '11:00')
    const rtoEnd = dateTime(candidate.date, '12:30')
    if ((candidate.vehicleId === 'car-07' || candidate.instructorId === 'instructor-01')
      && overlaps(start, end, rtoStart, rtoEnd)) {
      return {
        title: '409 – RTO Duty resource is locked',
        description: 'This instructor and car are reserved for RTO duty from 11:00 AM to 12:30 PM.',
      }
    }
  }

  const assignedBlock = rtoBlocks.find((block) => block.date === candidate.date
    && (block.instructorId === candidate.instructorId || block.vehicleIds.includes(candidate.vehicleId))
    && overlaps(start, end, dateTime(block.date, '11:00'), dateTime(block.date, '12:30')))
  if (assignedBlock) {
    return {
      title: '409 – RTO Duty resource is locked',
      description: 'This instructor or practice car is assigned to an RTO Duty block from 11:00 AM to 12:30 PM.',
    }
  }

  const vehicle = vehicles.find((item) => item.id === candidate.vehicleId)
  if (vehicle?.status === 'MAINTENANCE'
    && overlaps(start, end, dateTime(candidate.date, '12:00'), dateTime(candidate.date, '16:00'))) {
    return { title: '409 – Vehicle is in maintenance', description: `${vehicle.model} is unavailable from 12:00 PM to 4:00 PM.` }
  }
  return null
}

function findSimulatorConflict(
  candidate: SimulatorSession,
  sessions: SimulatorSession[],
  simulators: SimulatorConfig[],
  instructors: MockInstructor[],
  lessons: CalendarLesson[],
  rtoBlocks: RtoDutyBlock[],
): ConflictInfo | null {
  const simulator = simulators.find((item) => item.id === candidate.simulatorId)
  if (!simulator) return { title: '409 – Simulator unavailable', description: 'Select an available simulator to continue.' }
  const end = addMinutes(candidate.start, candidate.durationMinutes)
  if (timePart(candidate.start) < simulator.availabilityStart || timePart(end) > simulator.availabilityEnd) {
    return {
      title: `409 – ${simulator.name} is unavailable`,
      description: `Choose a start time within ${simulator.availabilityStart}–${simulator.availabilityEnd}.`,
    }
  }

  const simulatorConflict = sessions.find((session) => session.id !== candidate.id
    && session.date === candidate.date
    && session.simulatorId === candidate.simulatorId
    && overlaps(candidate.start, end, session.start, addMinutes(session.start, session.durationMinutes)))
  if (simulatorConflict) {
    const article = simulatorConflict.attendance === 'Attended' ? 'an' : 'a'
    return {
      title: `409 – ${simulator.name} already booked`,
      description: `Capacity is one. ${simulatorConflict.learnerName} has ${article} ${simulatorConflict.attendance.toLowerCase()} session from ${formatClock(simulatorConflict.start)} to ${formatClock(addMinutes(simulatorConflict.start, simulatorConflict.durationMinutes))}.`,
    }
  }

  if (!candidate.supervisionRequired || !candidate.instructorId) return null
  const instructor = instructors.find((item) => item.id === candidate.instructorId)
  const busyLesson = lessons.find((lesson) => lesson.date === candidate.date
    && lesson.status !== 'CANCELLED'
    && lesson.status !== 'NO_SHOW'
    && lesson.instructorId === candidate.instructorId
    && overlaps(candidate.start, end, lesson.start, addMinutes(lesson.start, lesson.durationMinutes + lesson.bufferMinutes)))
  const busySimulator = sessions.find((session) => session.id !== candidate.id
    && session.date === candidate.date
    && session.supervisionRequired
    && session.instructorId === candidate.instructorId
    && overlaps(candidate.start, end, session.start, addMinutes(session.start, session.durationMinutes)))
  const assignedBlock = rtoBlocks.find((block) => block.date === candidate.date
    && block.instructorId === candidate.instructorId
    && overlaps(candidate.start, end, dateTime(block.date, '11:00'), dateTime(block.date, '12:30')))
  const staticRtoDuty = candidate.instructorId === 'instructor-01'
    && overlaps(candidate.start, end, dateTime(candidate.date, '11:00'), dateTime(candidate.date, '12:30'))
  if (busyLesson || busySimulator || assignedBlock || staticRtoDuty) {
    return {
      title: `409 – Instructor ${instructor?.name ?? 'unavailable' } is busy`,
      description: busyLesson
        ? `Instructor supervision overlaps a driving lesson from ${formatClock(busyLesson.start)} to ${formatClock(addMinutes(busyLesson.start, busyLesson.durationMinutes))}.`
        : busySimulator
          ? 'This instructor is already supervising another simulator session.'
          : 'This instructor is reserved for RTO Duty during this time.',
    }
  }
  return null
}

function simulatorAlternativeSlots(
  date: string,
  sessions: SimulatorSession[],
  simulators: SimulatorConfig[],
  learners: MockLearner[],
  learnerId: string,
  sessionNumber: number,
  supervisionRequired: boolean,
  instructors: MockInstructor[],
  lessons: CalendarLesson[],
  rtoBlocks: RtoDutyBlock[],
) {
  const alternatives: SimulatorBookingSeed[] = []
  const reservations: SimulatorSession[] = []
  const learner = learners.find((item) => item.id === learnerId)
  for (let dayOffset = 0; dayOffset <= 7; dayOffset += 1) {
    const optionDate = new Date(`${date}T12:00:00`)
    optionDate.setDate(optionDate.getDate() + dayOffset)
    const candidateDate = formatDate(optionDate)
    for (const simulator of simulators) {
      const [startHour, startMinute] = simulator.availabilityStart.split(':').map(Number)
      const [endHour, endMinute] = simulator.availabilityEnd.split(':').map(Number)
      const firstMinute = startHour * 60 + startMinute
      const lastMinute = endHour * 60 + endMinute - simulator.durationMinutes
      const now = new Date()
      const nowMinutes = now.getHours() * 60 + now.getMinutes()
      const earliest = candidateDate === todayISO()
        ? Math.max(firstMinute, Math.ceil(nowMinutes / 30) * 30)
        : firstMinute
      for (let minute = earliest; minute <= lastMinute; minute += 30) {
        const time = `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`
        const supervisors: Array<string | undefined> = supervisionRequired
          ? instructors.filter((item) => item.status !== 'OFF_DUTY').map((item) => item.id)
          : [undefined]
        for (const instructorId of supervisors) {
          const proposal: SimulatorSession = {
            id: `simulator-alternative-${alternatives.length}`,
            learnerId,
            learnerName: learner?.name ?? 'Learner',
            simulatorId: simulator.id,
            date: candidateDate,
            start: dateTime(candidateDate, time),
            durationMinutes: simulator.durationMinutes,
            sessionNumber,
            totalSessions: 4,
            attendance: 'Booked',
            supervisionRequired,
            instructorId,
          }
          if (findSimulatorConflict(proposal, [...sessions, ...reservations], simulators, instructors, lessons, rtoBlocks)) continue
          alternatives.push({
            date: candidateDate,
            time,
            simulatorId: simulator.id,
            learnerId,
            sessionNumber,
            instructorId,
            supervisionRequired,
          })
          reservations.push(proposal)
          break
        }
        if (alternatives.length === 3) return alternatives
      }
    }
  }
  return alternatives
}

function validateRtoBlock(
  block: RtoDutyBlock,
  lessons: CalendarLesson[],
  existingBlocks: RtoDutyBlock[],
) {
  const start = dateTime(block.date, '11:00')
  const end = dateTime(block.date, '12:30')
  if (block.instructorId === 'instructor-01' || block.vehicleIds.includes('car-07')) {
    return 'Car 7 and Sanjay Pawar are already reserved for the daily RTO duty block.'
  }
  const lessonConflict = lessons.find((lesson) => lesson.date === block.date
    && (lesson.instructorId === block.instructorId || block.vehicleIds.includes(lesson.vehicleId))
    && overlaps(start, end, lesson.start, addMinutes(lesson.start, lesson.durationMinutes + lesson.bufferMinutes)))
  if (lessonConflict) {
    return `${lessonConflict.learnerName} already has a lesson on this instructor or car during the RTO block.`
  }
  const blockConflict = existingBlocks.find((existing) => existing.date === block.date
    && (existing.instructorId === block.instructorId || existing.vehicleIds.some((id) => block.vehicleIds.includes(id))))
  if (blockConflict) return 'This instructor or car is already assigned to another RTO Duty block that day.'
  return null
}

function getAlternativeSlots(
  date: string,
  lessons: CalendarLesson[],
  vehicles: MockVehicle[],
  instructors: MockInstructor[],
  rtoBlocks: RtoDutyBlock[],
) {
  const slots: Array<{ date: string; time: string; vehicleId: string; instructorId: string; label: string }> = []
  const reservedAlternatives: CalendarLesson[] = []
  for (const time of ['15:30', '16:30', '17:30', '18:00']) {
    let foundSlot = false
    for (const vehicle of vehicles) {
      if (vehicle.status === 'MAINTENANCE') continue
      for (const instructor of instructors) {
        if (instructor.status === 'OFF_DUTY') continue
        const proposal: CalendarLesson = {
          id: 'alternative-slot-check',
          learnerId: '',
          learnerName: 'Alternative',
          vehicleId: vehicle.id,
          instructorId: instructor.id,
          date,
          start: dateTime(date, time),
          durationMinutes: 45,
          bufferMinutes: 30,
          pickup: 'home',
          status: 'BOOKED',
        }
        if (findConflict(proposal, [...lessons, ...reservedAlternatives], vehicles, instructors, undefined, rtoBlocks)) continue
        slots.push({
          date,
          time,
          vehicleId: vehicle.id,
          instructorId: instructor.id,
          label: `${vehicle.type === 'CAR' ? 'Car' : 'Scooter'} ${vehicle.id.split('-')[1]} · ${instructor.name}`,
        })
        reservedAlternatives.push(proposal)
        foundSlot = true
        break
      }
      if (foundSlot) break
    }
    if (slots.length === 3) break
  }
  return slots
}

function makeCalendarLessons(
  rows: CalendarLesson[],
  learners: MockLearner[],
  vehicles: MockVehicle[],
  packages: MockPackage[],
  mode: DrivingResourceMode,
  vehicleTypeFilter: 'all' | VehicleType,
  womenOnly: boolean,
  shift: 'all' | 'morning' | 'afternoon' | 'evening',
  instructors: MockInstructor[],
  statusFilter: 'all' | LessonStatus,
) {
  return rows.filter((lesson) => {
    if (statusFilter !== 'all' && lesson.status !== statusFilter) return false
    const vehicle = vehicles.find((item) => item.id === lesson.vehicleId)
    if (mode === 'vehicles' && vehicleTypeFilter !== 'all' && vehicle?.type !== vehicleTypeFilter) return false
    if (womenOnly && Number(lesson.instructorId.split('-')[1]) % 2 !== 0) return false
    const time = minutesOfDay(lesson.start)
    if (shift === 'morning' && (time < 360 || time >= 720)) return false
    if (shift === 'afternoon' && (time < 720 || time >= 1020)) return false
    if (shift === 'evening' && (time < 1020 || time >= 1200)) return false
    return Boolean(learners.find((learner) => learner.id === lesson.learnerId))
      && Boolean(packages.length)
      && Boolean(instructors.find((instructor) => instructor.id === lesson.instructorId))
  })
}

function MiniMonth({
  date,
  month,
  onDateChange,
  onMonthChange,
}: {
  date: string
  month: Date
  onDateChange: (date: string) => void
  onMonthChange: (date: Date) => void
}) {
  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1)
    const offset = (first.getDay() + 6) % 7
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(first)
      day.setDate(first.getDate() - offset + index)
      return day
    })
  }, [month])

  return (
    <aside className="calendar-mini-month" aria-label="Mini calendar">
      <div className="calendar-mini-month__heading">
        <strong>{month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</strong>
        <div>
          <button type="button" aria-label="Previous month" onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
          <button type="button" aria-label="Next month" onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="calendar-mini-month__grid calendar-mini-month__weekdays">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}
      </div>
      <div className="calendar-mini-month__grid">
        {days.map((day) => {
          const value = formatDate(day)
          return (
            <button
              type="button"
              key={value}
              aria-label={day.toLocaleDateString('en-IN', { dateStyle: 'full' })}
              aria-pressed={value === date}
              className={[
                'calendar-mini-month__day',
                day.getMonth() !== month.getMonth() ? 'is-outside' : '',
                value === date ? 'is-selected' : '',
                value === todayISO() ? 'is-today' : '',
              ].filter(Boolean).join(' ')}
              onClick={() => {
                onDateChange(value)
                if (day.getMonth() !== month.getMonth()) onMonthChange(new Date(day.getFullYear(), day.getMonth(), 1))
              }}
            >
              {day.getDate()}
            </button>
          )
        })}
      </div>
      <div className="calendar-mini-month__aside-note">
        <span className="calendar-dot calendar-dot--free" /> Available slots are shown in green
      </div>
    </aside>
  )
}

function ShiftEditorDialog({
  instructor,
  date,
  day,
  onClose,
  onSave,
}: {
  instructor: MockInstructor
  date: string
  day: ShiftDay
  onClose: () => void
  onSave: (shift: ShiftDay) => void
}) {
  const [isOff, setIsOff] = useState(day.off)
  const [split, setSplit] = useState(day.shifts.length > 1)
  const [start1, setStart1] = useState(day.shifts[0]?.start ?? '08:00')
  const [end1, setEnd1] = useState(day.shifts[0]?.end ?? '16:00')
  const [start2, setStart2] = useState(day.shifts[1]?.start ?? '16:00')
  const [end2, setEnd2] = useState(day.shifts[1]?.end ?? '20:00')
  const [errorMessage, setErrorMessage] = useState('')

  return (
    <section className="calendar-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <form className="calendar-shift-dialog" role="dialog" aria-modal="true" aria-labelledby="shift-editor-title" onSubmit={(event) => {
        event.preventDefault()
        if (isOff) {
          onSave({ off: true, shifts: [] })
          return
        }
        if (start1 >= end1 || (split && (start2 >= end2 || start2 < end1))) {
          setErrorMessage('Shift times must be valid and split shifts cannot overlap.')
          return
        }
        onSave({
          off: false,
          shifts: split ? [{ start: start1, end: end1 }, { start: start2, end: end2 }] : [{ start: start1, end: end1 }],
        })
      }}>
        <header className="calendar-dialog-header">
          <div>
            <p className="calendar-dialog-eyebrow">Weekly availability</p>
            <h2 id="shift-editor-title">{instructor.name}</h2>
            <p className="calendar-shift-dialog-date">{new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { dateStyle: 'full' })}</p>
          </div>
          <button type="button" className="calendar-dialog-close" aria-label="Close shift editor" onClick={onClose}><X size={18} /></button>
        </header>
        <label className="calendar-offday-toggle">
          <input type="checkbox" checked={isOff} onChange={(event) => setIsOff(event.target.checked)} />
          <span><strong>Mark as off-day</strong><small>Instructor is unavailable for the full day</small></span>
        </label>
        {!isOff && (
          <>
            <label className="calendar-form-field">Shift arrangement
              <select value={split ? 'split' : 'single'} onChange={(event) => setSplit(event.target.value === 'split')}>
                <option value="single">Single shift</option>
                <option value="split">Split shift</option>
              </select>
            </label>
            <div className="calendar-shift-time-row">
              <label className="calendar-form-field">Shift 1 starts<input type="time" min="06:00" max="19:45" required value={start1} onChange={(event) => setStart1(event.target.value)} /></label>
              <label className="calendar-form-field">Shift 1 ends<input type="time" min="06:15" max="20:00" required value={end1} onChange={(event) => setEnd1(event.target.value)} /></label>
            </div>
            {split && <div className="calendar-shift-time-row">
              <label className="calendar-form-field">Shift 2 starts<input type="time" min="06:00" max="19:45" required value={start2} onChange={(event) => setStart2(event.target.value)} /></label>
              <label className="calendar-form-field">Shift 2 ends<input type="time" min="06:15" max="20:00" required value={end2} onChange={(event) => setEnd2(event.target.value)} /></label>
            </div>}
          </>
        )}
        {errorMessage && <p className="calendar-dialog-error" role="alert">{errorMessage}</p>}
        <footer className="calendar-dialog-actions">
          <button type="button" className="calendar-secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="calendar-primary-button"><Pencil size={15} /> Save shift</button>
        </footer>
      </form>
    </section>
  )
}

function RtoDutyDialog({
  weekStart,
  instructors,
  vehicles,
  learners,
  rotationIds,
  lessons,
  existingBlocks,
  onClose,
  onSave,
}: {
  weekStart: string
  instructors: MockInstructor[]
  vehicles: MockVehicle[]
  learners: MockLearner[]
  rotationIds: string[]
  lessons: CalendarLesson[]
  existingBlocks: RtoDutyBlock[]
  onClose: () => void
  onSave: (block: RtoDutyBlock) => void
}) {
  const blockId = useId()
  const [date, setDate] = useState(weekStart)
  const [instructorId, setInstructorId] = useState(rotationIds.find((id) => id !== 'instructor-01') ?? instructors[0]?.id ?? '')
  const [vehicleIds, setVehicleIds] = useState<string[]>([])
  const [learnerIds, setLearnerIds] = useState<string[]>([])
  const [errorMessage, setErrorMessage] = useState('')
  const cars = vehicles.filter((vehicle) => vehicle.type === 'CAR' && vehicle.status !== 'MAINTENANCE')
  const eligibleLearners = learners.filter((learner) => learner.status === 'ENROLLED' || learner.status === 'TRIAL')

  function toggleValue(values: string[], setValues: (values: string[]) => void, value: string) {
    setValues(values.includes(value) ? values.filter((item) => item !== value) : [...values, value])
  }

  return (
    <section className="calendar-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <form className="calendar-rto-dialog" role="dialog" aria-modal="true" aria-labelledby="rto-dialog-title" onSubmit={(event) => {
        event.preventDefault()
        if (!vehicleIds.length || !learnerIds.length) {
          setErrorMessage('Choose at least one practice car and one learner.')
          return
        }
        const block: RtoDutyBlock = {
          id: `rto-${blockId.replace(/:/g, '')}`,
          date,
          instructorId,
          vehicleIds,
          learnerIds,
        }
        const conflictMessage = validateRtoBlock(block, lessons, existingBlocks)
        if (conflictMessage) {
          setErrorMessage(conflictMessage)
          return
        }
        onSave(block)
      }}>
        <header className="calendar-dialog-header">
          <div>
            <p className="calendar-dialog-eyebrow">RTO preparation</p>
            <h2 id="rto-dialog-title">Create RTO Duty block</h2>
            <p className="calendar-shift-dialog-date">Locks the instructor and selected cars from 11:00 AM–12:30 PM.</p>
          </div>
          <button type="button" className="calendar-dialog-close" aria-label="Close RTO Duty dialog" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="calendar-form-grid">
          <label className="calendar-form-field">Date<input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <label className="calendar-form-field">Instructor
            <select required value={instructorId} onChange={(event) => setInstructorId(event.target.value)}>
              {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name}{rotationIds.includes(instructor.id) ? ' · in weekly rotation' : ''}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="calendar-choice-group">
          <legend>Practice car(s)</legend>
          <div className="calendar-choice-grid">
            {cars.map((vehicle) => (
              <label key={vehicle.id} className="calendar-choice-card">
                <input type="checkbox" checked={vehicleIds.includes(vehicle.id)} onChange={() => toggleValue(vehicleIds, setVehicleIds, vehicle.id)} />
                <Car size={15} /><span>{vehicle.id.replace('car-', 'Car ')}<small>{vehicle.registration}</small></span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="calendar-choice-group">
          <legend>Learners in batch <small>{learnerIds.length} selected</small></legend>
          <div className="calendar-rto-learners">
            {eligibleLearners.map((learner) => (
              <label key={learner.id} className="calendar-rto-learner">
                <input type="checkbox" checked={learnerIds.includes(learner.id)} onChange={() => toggleValue(learnerIds, setLearnerIds, learner.id)} />
                <span>{learner.name}<small>{learner.area}</small></span>
              </label>
            ))}
          </div>
        </fieldset>
        {errorMessage && <p className="calendar-dialog-error" role="alert">{errorMessage}</p>}
        <footer className="calendar-dialog-actions">
          <button type="button" className="calendar-secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="calendar-primary-button"><ShieldCheck size={16} /> Create block</button>
        </footer>
      </form>
    </section>
  )
}

function ShiftsPanel({
  instructors,
  vehicles,
  learners,
  lessons,
  rtoBlocks,
  shiftOverrides,
  rotationByWeek,
  onSaveShift,
  onSaveRotation,
  onCreateRtoBlock,
}: {
  instructors: MockInstructor[]
  vehicles: MockVehicle[]
  learners: MockLearner[]
  lessons: CalendarLesson[]
  rtoBlocks: RtoDutyBlock[]
  shiftOverrides: Record<string, ShiftDay>
  rotationByWeek: Record<string, string[]>
  onSaveShift: (weekStart: string, instructorId: string, weekdayIndex: number, shift: ShiftDay) => void
  onSaveRotation: (weekStart: string, instructorIds: string[]) => void
  onCreateRtoBlock: (block: RtoDutyBlock) => void
}) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const [editor, setEditor] = useState<{ instructor: MockInstructor; date: string; day: ShiftDay } | null>(null)
  const [showRtoDialog, setShowRtoDialog] = useState(false)
  const [rotationMessage, setRotationMessage] = useState('')
  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart])
  const rotationIds = rotationByWeek[weekStart] ?? instructors.slice(0, 3).map((instructor) => instructor.id)
  const weekEnd = weekDates[6]
  const offDayCounts = instructors.map((instructor, instructorIndex) => weekDates.filter((_, weekdayIndex) => {
    const key = `${weekStart}:${instructor.id}:${weekdayIndex}`
    return (shiftOverrides[key] ?? defaultShiftDay(instructorIndex, weekdayIndex)).off
  }).length)
  const offDaySummary = offDayCounts.length && offDayCounts.every((count) => count === offDayCounts[0])
    ? String(offDayCounts[0])
    : 'Varies'

  function moveWeek(amount: number) {
    const next = new Date(`${weekStart}T12:00:00`)
    next.setDate(next.getDate() + amount * 7)
    setWeekStart(formatDate(next))
    setRotationMessage('')
  }

  function toggleRotation(instructorId: string, checked: boolean) {
    const next = checked
      ? [...rotationIds, instructorId]
      : rotationIds.filter((id) => id !== instructorId)
    if (next.length < 3 || next.length > 5) {
      setRotationMessage('RTO Duty rotation needs 3–5 instructors each week.')
      return
    }
    setRotationMessage('')
    onSaveRotation(weekStart, next)
  }

  return (
    <section className="calendar-shifts-page">
      <header className="calendar-shifts-heading">
        <div>
          <p className="calendar-dialog-eyebrow">Team availability</p>
          <h2>Shifts &amp; RTO duty</h2>
          <p>Coordinate weekly coverage and exam-day practice assignments.</p>
        </div>
        <div className="calendar-week-navigation">
          <button type="button" aria-label="Previous week" onClick={() => moveWeek(-1)}><ChevronLeft size={17} /></button>
          <button type="button" aria-label="Next week" onClick={() => moveWeek(1)}><ChevronRight size={17} /></button>
          <strong>{new Date(`${weekStart}T12:00:00`).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} – {new Date(`${weekEnd}T12:00:00`).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}</strong>
        </div>
      </header>

      <div className="calendar-shifts-overview">
        <section className="calendar-shift-card calendar-rotation-card">
          <header className="calendar-shift-card-heading">
            <div className="calendar-shift-card-icon"><RotateCw size={17} /></div>
            <div><h3>RTO Duty rotation</h3><p>Assign 3–5 instructors for this week</p></div>
            <span className="calendar-rotation-count">{rotationIds.length}/5</span>
          </header>
          <div className="calendar-rotation-list">
            {instructors.map((instructor) => (
              <label key={instructor.id} className="calendar-rotation-option">
                <input
                  type="checkbox"
                  checked={rotationIds.includes(instructor.id)}
                  disabled={(rotationIds.length <= 3 && rotationIds.includes(instructor.id)) || (rotationIds.length >= 5 && !rotationIds.includes(instructor.id))}
                  onChange={(event) => toggleRotation(instructor.id, event.target.checked)}
                />
                <span>{instructor.name}<small>{instructor.area}</small></span>
              </label>
            ))}
          </div>
          {rotationMessage && <p className="calendar-dialog-error" role="alert">{rotationMessage}</p>}
          <div className="calendar-rotation-footer">
            <span>{rotationIds.length} instructors assigned</span>
            <button type="button" className="calendar-primary-button" onClick={() => setShowRtoDialog(true)}><Plus size={15} /> Create RTO Duty block</button>
          </div>
        </section>

        <section className="calendar-shift-card calendar-shift-summary">
          <div className="calendar-shift-card-heading">
            <div className="calendar-shift-card-icon calendar-shift-card-icon--blue"><CalendarRange size={17} /></div>
            <div><h3>Weekly coverage</h3><p>10 instructors · staggered rest days</p></div>
          </div>
          <div className="calendar-coverage-stats">
            <div><strong>{instructors.length}</strong><span>instructors</span></div>
            <div><strong>{offDaySummary}</strong><span>off-days each</span></div>
            <div><strong>{rtoBlocks.filter((block) => weekDates.includes(block.date)).length}</strong><span>RTO blocks</span></div>
          </div>
          <p className="calendar-coverage-note">Click any day below to edit availability or configure a split shift.</p>
        </section>
      </div>

      <section className="calendar-shift-card calendar-weekly-grid-card">
        <header className="calendar-shift-card-heading">
          <div className="calendar-shift-card-icon calendar-shift-card-icon--green"><Users size={17} /></div>
          <div><h3>Instructor weekly grid</h3><p>Tap a day to edit its hours or off-day status.</p></div>
        </header>
        <div className="calendar-week-grid-scroll">
          <table className="calendar-week-grid">
            <thead>
              <tr>
                <th scope="col">Instructor</th>
                {weekDates.map((date, index) => (
                  <th scope="col" key={date}>
                    <span>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index]}</span>
                    <small>{new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {instructors.map((instructor, instructorIndex) => (
                <tr key={instructor.id}>
                  <th scope="row"><strong>{instructor.name}</strong><small>{instructor.area}</small></th>
                  {weekDates.map((date, weekdayIndex) => {
                    const shiftKey = `${weekStart}:${instructor.id}:${weekdayIndex}`
                    const day = shiftOverrides[shiftKey] ?? defaultShiftDay(instructorIndex, weekdayIndex)
                    return (
                      <td key={date}>
                        <button
                          type="button"
                          className={`calendar-shift-cell ${day.off ? 'is-off' : ''} ${day.shifts.length > 1 ? 'is-split' : ''}`}
                          aria-label={`${instructor.name}, ${date}, ${day.off ? 'off day' : day.shifts.map((item) => `${item.start} to ${item.end}`).join(' and ')}`}
                          onClick={() => setEditor({ instructor, date, day })}
                        >
                          {day.off ? <span className="calendar-shift-off">Off</span> : day.shifts.map((item) => <span className="calendar-shift-time" key={`${item.start}-${item.end}`}>{item.start}–{item.end}</span>)}
                          <small><Pencil size={10} /> Edit</small>
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editor && (
        <ShiftEditorDialog
          instructor={editor.instructor}
          date={editor.date}
          day={editor.day}
          onClose={() => setEditor(null)}
          onSave={(value) => {
            const weekdayIndex = weekDates.indexOf(editor.date)
            onSaveShift(weekStart, editor.instructor.id, weekdayIndex, value)
            setEditor(null)
          }}
        />
      )}

      {showRtoDialog && (
        <RtoDutyDialog
          weekStart={weekStart}
          instructors={instructors}
          vehicles={vehicles}
          learners={learners}
          rotationIds={rotationIds}
          lessons={lessons}
          existingBlocks={rtoBlocks}
          onClose={() => setShowRtoDialog(false)}
          onSave={(block) => {
            onCreateRtoBlock(block)
            setShowRtoDialog(false)
          }}
        />
      )}
    </section>
  )
}

function SimulatorBookingDialog({
  seed,
  learners,
  simulators,
  instructors,
  lessons,
  sessions,
  rtoBlocks,
  onClose,
  onConflict,
  onSave,
}: {
  seed: SimulatorBookingSeed
  learners: MockLearner[]
  simulators: SimulatorConfig[]
  instructors: MockInstructor[]
  lessons: CalendarLesson[]
  sessions: SimulatorSession[]
  rtoBlocks: RtoDutyBlock[]
  onClose: () => void
  onConflict: (info: ConflictInfo, context: NonNullable<SimulatorConflict['simulatorContext']>) => void
  onSave: (session: SimulatorSession) => void
}) {
  const bookingId = useId()
  const eligibleLearners = learners.filter((learner) =>
    simulatorPackageIds.includes(learner.packageId)
    && (learner.status === 'ENROLLED' || learner.status === 'TRIAL'),
  )
  const defaultLearnerId = seed.learnerId ?? eligibleLearners[0]?.id ?? ''
  const [learnerId, setLearnerId] = useState(defaultLearnerId)
  const [simulatorId, setSimulatorId] = useState(seed.simulatorId ?? simulators[0]?.id ?? '')
  const [sessionNumber, setSessionNumber] = useState(seed.sessionNumber ?? Math.min(
    (sessions.filter((session) => session.learnerId === defaultLearnerId).length % 4) + 1,
    4,
  ))
  const [attendance, setAttendance] = useState<SimulatorAttendance>('Booked')
  const [supervisionRequired, setSupervisionRequired] = useState(seed.supervisionRequired ?? false)
  const [instructorId, setInstructorId] = useState(seed.instructorId ?? instructors.find((instructor) => instructor.status === 'AVAILABLE' && instructor.id !== 'instructor-01')?.id ?? instructors[0]?.id ?? '')
  const [startTime, setStartTime] = useState(seed.time)
  const learner = eligibleLearners.find((item) => item.id === learnerId)
  const simulator = simulators.find((item) => item.id === simulatorId)
  const duration = simulator?.durationMinutes ?? 30

  return (
    <section className="calendar-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <form className="calendar-booking-dialog calendar-simulator-booking-dialog" role="dialog" aria-modal="true" aria-labelledby="simulator-booking-title" onSubmit={(event) => {
        event.preventDefault()
        const session: SimulatorSession = {
          id: `simulator-booking-${bookingId.replace(/:/g, '')}`,
          learnerId,
          learnerName: learner?.name ?? 'Learner',
          simulatorId,
          date: seed.date,
          start: dateTime(seed.date, startTime),
          durationMinutes: duration,
          sessionNumber,
          totalSessions: 4,
          attendance,
          supervisionRequired,
          instructorId: supervisionRequired ? instructorId : undefined,
        }
        const conflict = findSimulatorConflict(session, sessions, simulators, instructors, lessons, rtoBlocks)
        if (conflict) {
          onConflict(conflict, { date: seed.date, learnerId, sessionNumber, supervisionRequired })
          onClose()
          return
        }
        onSave(session)
      }}>
        <header className="calendar-dialog-header">
          <div>
            <p className="calendar-dialog-eyebrow">Simulator session</p>
            <h2 id="simulator-booking-title">Book simulator session</h2>
          </div>
          <button type="button" className="calendar-dialog-close" aria-label="Close simulator booking dialog" onClick={onClose}><X size={18} /></button>
        </header>
        <label className="calendar-form-field">Learner
          <select required value={learnerId} onChange={(event) => setLearnerId(event.target.value)}>
            {eligibleLearners.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <div className="calendar-form-grid">
          <label className="calendar-form-field">Simulator
            <select required value={simulatorId} onChange={(event) => setSimulatorId(event.target.value)}>
              {simulators.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.durationMinutes} min</option>)}
            </select>
          </label>
          <label className="calendar-form-field">Date<input type="date" value={seed.date} readOnly /></label>
        </div>
        <div className="calendar-form-grid calendar-form-grid--three">
          <label className="calendar-form-field">Start time<input type="time" min={simulator?.availabilityStart ?? '06:00'} max={simulator?.availabilityEnd ?? '20:00'} required value={startTime} onChange={(event) => setStartTime(event.target.value)} /></label>
          <label className="calendar-form-field">Session number
            <select value={sessionNumber} onChange={(event) => setSessionNumber(Number(event.target.value))}>
              {[1, 2, 3, 4].map((number) => <option key={number} value={number}>{number} of 4</option>)}
            </select>
          </label>
          <label className="calendar-form-field">Attendance
            <select value={attendance} onChange={(event) => setAttendance(event.target.value as SimulatorAttendance)}>
              <option value="Booked">Booked</option><option value="Attended">Attended</option><option value="Missed">Missed</option>
            </select>
          </label>
        </div>
        <div className="calendar-duration-summary"><Clock3 size={16} /><span>{duration} minute session</span><small>{simulator?.availabilityStart}–{simulator?.availabilityEnd} availability</small></div>
        <label className="calendar-offday-toggle calendar-supervision-toggle">
          <input type="checkbox" checked={supervisionRequired} onChange={(event) => setSupervisionRequired(event.target.checked)} />
          <span><strong>Instructor supervision required</strong><small>Also reserve the instructor for this session.</small></span>
        </label>
        {supervisionRequired && (
          <label className="calendar-form-field">Supervising instructor
            <select required value={instructorId} onChange={(event) => setInstructorId(event.target.value)}>
              {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name}</option>)}
            </select>
          </label>
        )}
        <footer className="calendar-dialog-actions">
          <button type="button" className="calendar-secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="calendar-primary-button"><CalendarDays size={16} /> Book session</button>
        </footer>
      </form>
    </section>
  )
}

function SimulatorSettingsDialog({
  simulators,
  onClose,
  onSave,
}: {
  simulators: SimulatorConfig[]
  onClose: () => void
  onSave: (simulators: SimulatorConfig[]) => void
}) {
  const [drafts, setDrafts] = useState(simulators)
  const [errorMessage, setErrorMessage] = useState('')

  function updateSimulator(id: string, key: 'durationMinutes' | 'availabilityStart' | 'availabilityEnd', value: string | number) {
    setDrafts((current) => current.map((simulator) =>
      simulator.id === id ? { ...simulator, [key]: value } : simulator,
    ))
  }

  return (
    <section className="calendar-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <form className="calendar-simulator-settings-dialog" role="dialog" aria-modal="true" aria-labelledby="simulator-settings-title" onSubmit={(event) => {
        event.preventDefault()
        const invalid = drafts.find((simulator) => simulator.availabilityStart < '06:00'
          || simulator.availabilityEnd > '20:00'
          || simulator.availabilityStart >= simulator.availabilityEnd)
        if (invalid) {
          setErrorMessage(`${invalid.name} availability must be within 6:00 AM–8:00 PM and have a valid start and end.`)
          return
        }
        setErrorMessage('')
        onSave(drafts)
      }}>
        <header className="calendar-dialog-header">
          <div><p className="calendar-dialog-eyebrow">Simulator setup</p><h2 id="simulator-settings-title">Configure simulators</h2></div>
          <button type="button" className="calendar-dialog-close" aria-label="Close simulator settings" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="calendar-simulator-settings-list">
          {drafts.map((simulator) => (
            <fieldset key={simulator.id} className="calendar-simulator-setting">
              <legend>{simulator.name} <small>Capacity 1</small></legend>
              <label className="calendar-form-field">Session duration
                <select value={simulator.durationMinutes} onChange={(event) => updateSimulator(simulator.id, 'durationMinutes', Number(event.target.value))}>
                  {[15, 30, 45, 60, 90].map((duration) => <option key={duration} value={duration}>{duration} minutes</option>)}
                </select>
              </label>
              <div className="calendar-form-grid">
                <label className="calendar-form-field">Available from<input type="time" min="06:00" max="19:45" value={simulator.availabilityStart} onChange={(event) => updateSimulator(simulator.id, 'availabilityStart', event.target.value)} /></label>
                <label className="calendar-form-field">Available until<input type="time" min="06:15" max="20:00" value={simulator.availabilityEnd} onChange={(event) => updateSimulator(simulator.id, 'availabilityEnd', event.target.value)} /></label>
              </div>
            </fieldset>
          ))}
        </div>
        {errorMessage && <p className="calendar-dialog-error" role="alert">{errorMessage}</p>}
        <footer className="calendar-dialog-actions">
          <button type="button" className="calendar-secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="calendar-primary-button"><Check size={16} /> Save settings</button>
        </footer>
      </form>
    </section>
  )
}

function OfficerCalendarPage() {
  const audit = useAudit()
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['officer-calendar'],
    queryFn: async () => {
      const [learners, vehicles, instructors, lessons, packages] = await Promise.all([
        api.getLearners(),
        api.getVehicles(),
        api.getInstructors(),
        api.getCurrentWeekLessons(),
        api.getPackages(),
      ])
      return { learners, vehicles, instructors, lessons, packages }
    },
  })
  const [selectedDate, setSelectedDate] = useState(todayISO)
  const [month, setMonth] = useState(() => new Date())
  const [activeTab, setActiveTab] = useState<'calendar' | 'shifts'>('calendar')
  const [resourceMode, setResourceMode] = useState<ResourceMode>('vehicles')
  const [simulators, setSimulators] = useState(initialSimulators)
  const [simulatorAdditions, setSimulatorAdditions] = useState<SimulatorSession[]>([])
  const [simulatorBookingSeed, setSimulatorBookingSeed] = useState<SimulatorBookingSeed | null>(null)
  const [simulatorSettingsOpen, setSimulatorSettingsOpen] = useState(false)
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<'all' | VehicleType>('all')
  const [lessonStatusFilter, setLessonStatusFilter] = useState<'all' | LessonStatus>('all')
  const [womenOnly, setWomenOnly] = useState(false)
  const [shift, setShift] = useState<'all' | 'morning' | 'afternoon' | 'evening'>('all')
  const [overrides, setOverrides] = useState<Record<string, Placement>>({})
  const [additions, setAdditions] = useState<CalendarLesson[]>([])
  const [bookingSeed, setBookingSeed] = useState<BookingSeed | null>(null)
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [cancelLessonId, setCancelLessonId] = useState<string | null>(null)
  const [cancelTargetStatus, setCancelTargetStatus] = useState<LessonStatus | null>(null)
  const [cancelUnderThreeHours, setCancelUnderThreeHours] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [approvalReason, setApprovalReason] = useState('')
  const [statusDialogError, setStatusDialogError] = useState('')
  const [conflict, setConflict] = useState<SimulatorConflict | null>(null)
  const [rtoBlocks, setRtoBlocks] = useState<RtoDutyBlock[]>([])
  const [shiftOverrides, setShiftOverrides] = useState<Record<string, ShiftDay>>({})
  const [rotationByWeek, setRotationByWeek] = useState<Record<string, string[]>>({})
  const lessonsWithStatus = useLessonsWithStatus(data?.lessons)
  const statusOverrides = useLessonStatusStore((state) => state.statusOverrides)
  const statusEvents = useLessonStatusStore((state) => state.events)
  const transitionLesson = useLessonStatusStore((state) => state.transitionLesson)
  const waitlistRequests = useLearnerBookingStore((state) => state.waitlistRequests)

  const allLessons = useMemo(() => data
    ? getLessons(lessonsWithStatus, data.learners, data.vehicles, data.packages, overrides, applyLessonStatusOverrides(additions, statusOverrides), selectedDate)
    : [], [data, lessonsWithStatus, overrides, additions, statusOverrides, selectedDate])
  const waitlistSlotAlerts = useMemo(() => waitlistRequests.flatMap((request) => {
    const opening = allLessons.find((lesson) =>
      lesson.date === request.date
      && timePart(lesson.start) === request.startTime
      && lesson.status === 'CANCELLED',
    )
    const learner = data?.learners.find((item) => item.id === request.learnerId)
    return opening && learner ? [{ request, opening, learner }] : []
  }), [allLessons, data, waitlistRequests])
  const simulatorSessions = useMemo(() => data
    ? [
      ...getDemoSimulatorSessions(data.learners, simulators, selectedDate),
      ...simulatorAdditions.filter((session) => session.date === selectedDate),
    ]
    : [], [data, simulators, selectedDate, simulatorAdditions])
  const visibleLessons = useMemo(() => data
    ? makeCalendarLessons(allLessons, data.learners, data.vehicles, data.packages, resourceMode === 'simulators' ? 'vehicles' : resourceMode, vehicleTypeFilter, womenOnly, shift, data.instructors, lessonStatusFilter)
    : [], [allLessons, data, resourceMode, vehicleTypeFilter, womenOnly, shift, lessonStatusFilter])
  const resources = useMemo(() => {
    if (!data) return []
    if (resourceMode === 'simulators') {
      return simulators.map((simulator) => ({ id: simulator.id, title: simulator.name }))
    }
    if (resourceMode === 'instructors') {
      return data.instructors.map((instructor) => ({ id: instructor.id, title: instructor.name }))
    }
    return data.vehicles
      .filter((vehicle) => vehicleTypeFilter === 'all' || vehicle.type === vehicleTypeFilter)
      .map((vehicle) => ({
        id: vehicle.id,
        title: `${vehicle.type === 'CAR' ? 'Car' : 'Scooter'} ${vehicle.id.split('-')[1]}`,
      }))
  }, [data, resourceMode, vehicleTypeFilter, simulators])
  const calendarEvents = useMemo(() => {
    if (!data) return []
    if (resourceMode === 'simulators') {
      return simulatorCalendarEvents(selectedDate, simulators, simulatorSessions)
    }
    return [
      ...resources.map((resource): EventInput => ({
        id: `free-${resource.id}-${selectedDate}`,
        start: dateTime(selectedDate, '06:00'),
        end: dateTime(selectedDate, '20:00'),
        resourceId: resource.id,
        display: 'background',
        classNames: ['calendar-event--free'],
        editable: false,
        extendedProps: { kind: 'free' },
      })),
      ...lessonEvents(visibleLessons, resourceMode, data.vehicles),
      ...buildBlockingEvents(selectedDate, resourceMode, data.vehicles, rtoBlocks),
    ]
  }, [data, visibleLessons, resourceMode, selectedDate, resources, rtoBlocks, simulators, simulatorSessions])
  const activeLesson = selectedLessonId ? allLessons.find((lesson) => lesson.id === selectedLessonId) : undefined
  const activeLearner = activeLesson ? data?.learners.find((learner) => learner.id === activeLesson.learnerId) : undefined
  const cancelLesson = cancelLessonId ? allLessons.find((lesson) => lesson.id === cancelLessonId) : undefined
  const cancelPackage = cancelLesson && data
    ? data.packages.find((item) => item.id === data.learners.find((learner) => learner.id === cancelLesson.learnerId)?.packageId)
    : undefined
  const statusQuotaConsumed = cancelTargetStatus === 'NO_SHOW'
    ? cancelPackage?.noShowConsumesQuota ?? false
    : cancelTargetStatus === 'CANCELLED' && cancelUnderThreeHours
      ? cancelPackage?.lateCancellationConsumesQuota ?? false
      : false

  function navigateDate(days: number) {
    const next = new Date(`${selectedDate}T12:00:00`)
    next.setDate(next.getDate() + days)
    const value = formatDate(next)
    setSelectedDate(value)
    setMonth(new Date(next.getFullYear(), next.getMonth(), 1))
  }

  function openBooking(seed: BookingSeed) {
    setBookingSeed(seed)
    setConflict(null)
  }

  function openLessonStatusDialog(lesson: CalendarLesson, targetStatus: LessonStatus) {
    setCancelLessonId(lesson.id)
    setCancelTargetStatus(targetStatus)
    const untilStart = new Date(lesson.start).getTime() - Date.now()
    setCancelUnderThreeHours(untilStart > -3 * 60 * 60 * 1000 && untilStart < 3 * 60 * 60 * 1000)
    setCancelReason('')
    setApprovalReason('')
    setStatusDialogError('')
    setSelectedLessonId(null)
  }

  function closeLessonStatusDialog() {
    setCancelLessonId(null)
    setCancelTargetStatus(null)
    setCancelUnderThreeHours(false)
    setCancelReason('')
    setApprovalReason('')
    setStatusDialogError('')
  }

  function openSimulatorBooking(seed: SimulatorBookingSeed) {
    setSimulatorBookingSeed(seed)
    setConflict(null)
  }

  function showConflict(info: ConflictInfo) {
    setConflict(info)
  }

  function updateLessonPlacement(lesson: CalendarLesson, start: string, resourceId: string) {
    if (!data || resourceMode === 'simulators') return false
    const vehicleId = resourceMode === 'vehicles' ? resourceId : lesson.vehicleId
    const instructorId = resourceMode === 'instructors' ? resourceId : lesson.instructorId
    const moved = { ...lesson, date: datePart(start), start, vehicleId, instructorId }
    const found = findConflict(moved, allLessons, data.vehicles, data.instructors, lesson.id, rtoBlocks)
    if (found) {
      showConflict(found)
      return false
    }
    setOverrides((current) => ({ ...current, [lesson.id]: { start, vehicleId, instructorId } }))
    audit({
      action: 'Lesson rescheduled or reassigned',
      entityType: 'lesson',
      entityId: lesson.id,
      entityLabel: `${lesson.learnerName} · ${lesson.date} ${lesson.start.slice(11, 16)}`,
      relatedEntityIds: [lesson.learnerId],
      before: { date: lesson.date, start: lesson.start, vehicleId: lesson.vehicleId, instructorId: lesson.instructorId },
      after: { date: datePart(start), start, vehicleId, instructorId },
      reason: 'Lesson placement changed in the officer calendar.',
    })
    setConflict(null)
    return true
  }

  const pageState = (isPending || isError || !data) && <PageQueryState
    className="officer-calendar-page"
    error={isError || !data ? error ?? new Error('The fleet schedule is unavailable.') : undefined}
    errorTitle="Could not load the calendar"
    isPending={isPending}
    loadingLabel="Loading the fleet schedule"
    onRetry={() => { void refetch() }}
  />
  if (pageState) return pageState
  if (!data) return <PageQueryState className="officer-calendar-page" error={error ?? new Error('The fleet schedule is unavailable.')} errorTitle="Could not load the calendar" isPending={false} loadingLabel="Loading the fleet schedule" onRetry={() => { void refetch() }} />

  const selectedDateLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  return (
    <main className="officer-calendar-page">
      <PageHeader
        actions={activeTab === 'calendar' ? (
          <button
            type="button"
            className="calendar-primary-button"
            onClick={() => resourceMode === 'simulators'
              ? openSimulatorBooking({ date: selectedDate, time: '09:00', simulatorId: simulators[0]?.id })
              : openBooking({ date: selectedDate, time: '09:00' })}
          >
            <Plus size={17} /> {resourceMode === 'simulators' ? 'Book simulator session' : 'New booking'}
          </button>
        ) : undefined}
        description="Schedule lessons across vehicles, instructors, and simulators."
        eyebrow="Officer workspace"
        title="Calendar"
      />

      <nav className="calendar-page-tabs" role="tablist" aria-label="Calendar workspace tabs">
        <button type="button" role="tab" aria-selected={activeTab === 'calendar'} className={activeTab === 'calendar' ? 'is-active' : ''} onClick={() => setActiveTab('calendar')}><CalendarDays size={15} /> Calendar</button>
        <button type="button" role="tab" aria-selected={activeTab === 'shifts'} className={activeTab === 'shifts' ? 'is-active' : ''} onClick={() => setActiveTab('shifts')}><CalendarRange size={15} /> Shifts</button>
      </nav>

      {activeTab === 'shifts' ? (
        <ShiftsPanel
          instructors={data.instructors}
          vehicles={data.vehicles}
          learners={data.learners}
          lessons={allLessons}
          rtoBlocks={rtoBlocks}
          shiftOverrides={shiftOverrides}
          rotationByWeek={rotationByWeek}
          onSaveShift={(weekStart, instructorId, weekdayIndex, day) => {
            const key = `${weekStart}:${instructorId}:${weekdayIndex}`
            setShiftOverrides((current) => ({ ...current, [key]: day }))
          }}
          onSaveRotation={(weekStart, instructorIds) => {
            setRotationByWeek((current) => ({ ...current, [weekStart]: instructorIds }))
          }}
          onCreateRtoBlock={(block) => {
            setRtoBlocks((current) => [...current, block])
            setSelectedDate(block.date)
            setMonth(new Date(`${block.date}T12:00:00`))
            setResourceMode('vehicles')
            setVehicleTypeFilter('all')
            setActiveTab('calendar')
          }}
        />
      ) : (
      <>
      <div className="calendar-toolbar">
        <div className="calendar-date-navigation">
          <button type="button" aria-label="Previous day" onClick={() => navigateDate(-1)}><ChevronLeft size={18} /></button>
          <button type="button" aria-label="Next day" onClick={() => navigateDate(1)}><ChevronRight size={18} /></button>
          <button type="button" className="calendar-today-button" onClick={() => { setSelectedDate(todayISO()); setMonth(new Date()) }}>Today</button>
          <strong>{selectedDateLabel}</strong>
        </div>
        <div className="calendar-view-switch" role="group" aria-label="Calendar resource view">
          <button type="button" className={resourceMode === 'vehicles' ? 'is-active' : ''} onClick={() => setResourceMode('vehicles')}><Car size={16} /> Cars and scooters <span>{data.vehicles.length}</span></button>
          <button type="button" className={resourceMode === 'instructors' ? 'is-active' : ''} onClick={() => setResourceMode('instructors')}><UserRound size={16} /> Instructors <span>{data.instructors.length}</span></button>
          <button type="button" className={resourceMode === 'simulators' ? 'is-active' : ''} onClick={() => setResourceMode('simulators')}><MonitorPlay size={16} /> Simulators <span>{simulators.length}</span></button>
        </div>
      </div>

      {conflict && (
        <div className="calendar-conflict">
          <ConflictBanner title={conflict.title} description={conflict.description} actionLabel="Dismiss" onAction={() => setConflict(null)} />
          <div className="calendar-alternatives">
            <strong>{resourceMode === 'simulators' ? 'Alternative simulator slots' : 'Three alternatives'}</strong>
            {resourceMode === 'simulators' && conflict.simulatorContext
              ? simulatorAlternativeSlots(
                conflict.simulatorContext.date,
                simulatorSessions,
                simulators,
                data.learners,
                conflict.simulatorContext.learnerId,
                conflict.simulatorContext.sessionNumber,
                conflict.simulatorContext.supervisionRequired,
                data.instructors,
                allLessons,
                rtoBlocks,
              ).map((slot) => (
                <button
                  type="button"
                  key={`${slot.time}-${slot.simulatorId}`}
                  onClick={() => {
                    setSelectedDate(slot.date)
                    setMonth(new Date(`${slot.date}T12:00:00`))
                    openSimulatorBooking(slot)
                  }}
                >
                  <span>{formatClock(dateTime(slot.date, slot.time))}</span>
                  <small>{slot.date !== selectedDate ? `${new Date(`${slot.date}T12:00:00`).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} · ` : ''}{simulators.find((simulator) => simulator.id === slot.simulatorId)?.name}{slot.instructorId ? ` · ${data.instructors.find((item) => item.id === slot.instructorId)?.name}` : ''}</small>
                  <span className="calendar-alternative-action">Use slot</span>
                </button>
              ))
              : resourceMode !== 'simulators' && getAlternativeSlots(selectedDate, allLessons, data.vehicles, data.instructors, rtoBlocks).map((slot) => (
              <button
                type="button"
                key={`${slot.time}-${slot.vehicleId}`}
                onClick={() => {
                  setResourceMode('vehicles')
                  openBooking({ date: slot.date, time: slot.time, resourceId: slot.vehicleId, vehicleId: slot.vehicleId, instructorId: slot.instructorId })
                }}
              >
                <span>{formatClock(dateTime(slot.date, slot.time))}</span>
                <small>{slot.label}</small>
                <span className="calendar-alternative-action">Use slot</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {resourceMode === 'simulators' ? (
        <div className="calendar-filter-bar calendar-simulator-controls">
          <span className="calendar-filter-label"><SlidersHorizontal size={15} /> Simulator tools</span>
          <button type="button" className="calendar-filter-chip" onClick={() => setSimulatorSettingsOpen(true)}><Pencil size={14} /> Configure simulators</button>
          <span className="calendar-filter-count">{simulatorSessions.filter((session) => session.date === selectedDate).length} sessions on this day</span>
        </div>
      ) : (
      <div className="calendar-filter-bar">
        <span className="calendar-filter-label"><SlidersHorizontal size={15} /> Filters</span>
        <label>
          <span className="sr-only">Vehicle type</span>
          <select value={vehicleTypeFilter} onChange={(event) => setVehicleTypeFilter(event.target.value as 'all' | VehicleType)}>
            <option value="all">All vehicle types</option>
            <option value="CAR">Cars</option>
            <option value="SCOOTER">Scooters</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Shift</span>
          <select value={shift} onChange={(event) => setShift(event.target.value as typeof shift)}>
            <option value="all">All shifts</option>
            <option value="morning">Morning · before noon</option>
            <option value="afternoon">Afternoon · 12–5 PM</option>
            <option value="evening">Evening · after 5 PM</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Lesson status</span>
          <select aria-label="Lesson status" value={lessonStatusFilter} onChange={(event) => setLessonStatusFilter(event.target.value as 'all' | LessonStatus)}>
            <option value="all">All lesson statuses</option>
            <option value="BOOKED">Booked</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="NO_SHOW">No show</option>
          </select>
        </label>
        <button type="button" className={`calendar-filter-chip ${womenOnly ? 'is-active' : ''}`} aria-pressed={womenOnly} onClick={() => setWomenOnly((current) => !current)}>
          <UserRound size={15} /> Woman instructor
        </button>
        <span className="calendar-filter-count">{visibleLessons.length} lessons</span>
      </div>
      )}

      {activeTab === 'calendar' && <section aria-label="Waitlist slot-fill alert" className="calendar-waitlist-alert" role="region">
        <div className="calendar-waitlist-summary">
          <span className="calendar-waitlist-icon"><Clock3 size={16} /></span>
          <div>
            <h2>Waitlist slot-fill</h2>
            <p>{waitlistSlotAlerts.length
              ? `${waitlistSlotAlerts.length} cancelled slot${waitlistSlotAlerts.length === 1 ? '' : 's'} match an active waitlist request.`
              : waitlistRequests.length
                ? `${waitlistRequests.length} active request${waitlistRequests.length === 1 ? '' : 's'}; no matching cancelled opening yet.`
                : 'No active waitlist requests. Matching alerts are planned for Phase 2.'}</p>
          </div>
          <PhaseTwoChip />
        </div>
        {waitlistSlotAlerts.map(({ request, opening, learner }) => (
          <article className="calendar-waitlist-match" key={request.id}>
            <span><strong>{learner.name}</strong><small>{new Date(`${request.date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {formatClock(opening.start)}</small></span>
            <button type="button" onClick={() => {
              setSelectedDate(request.date)
              setMonth(new Date(`${request.date}T12:00:00`))
              setResourceMode('vehicles')
            }}>View opening</button>
          </article>
        ))}
      </section>}

      <div className="calendar-workspace">
        <MiniMonth date={selectedDate} month={month} onDateChange={setSelectedDate} onMonthChange={setMonth} />
        <section className={`officer-calendar-main officer-calendar-main--${resourceMode}`} aria-label={`${resourceMode} schedule`}>
          <div className="calendar-legend">
            {resourceMode === 'simulators' ? (
              <>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--free" /> Available</span>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--maintenance" /> Unavailable</span>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--sim-booked" /> Booked</span>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--sim-attended" /> Attended</span>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--sim-missed" /> Missed</span>
              </>
            ) : (
              <>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--home" /> Home pick-up</span>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--school" /> School pick-up</span>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--rto" /> RTO duty</span>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--maintenance" /> Maintenance</span>
                <span><i className="calendar-legend__swatch calendar-legend__swatch--free" /> Free</span>
              </>
            )}
          </div>
          <div className="calendar-grid-scroll">
            {resourceMode !== 'simulators' && !visibleLessons.length && <EmptyState description="Try another date or clear the selected filters." title="No lessons match this view" />}
            <FullCalendar
              key={selectedDate}
              plugins={[resourceTimeGridPlugin, interactionPlugin]}
              initialView="resourceTimeGridDay"
              initialDate={selectedDate}
              schedulerLicenseKey={import.meta.env.VITE_FULLCALENDAR_LICENSE_KEY}
              headerToolbar={false}
              datesSet={(info) => {
                const next = formatDate(info.start)
                if (next !== selectedDate) setSelectedDate(next)
              }}
              resources={resources}
              events={calendarEvents}
              height="calc(100vh - 315px)"
              slotMinTime="06:00:00"
              slotMaxTime="20:00:00"
              slotDuration="00:15:00"
              slotLabelInterval="01:00"
              slotLabelFormat={{ hour: 'numeric', minute: '2-digit', hour12: true }}
              allDaySlot={false}
              nowIndicator
              editable
              eventStartEditable
              eventDurationEditable={false}
              eventResourceEditable
              eventAllow={(_dropInfo, draggedEvent) => draggedEvent?.extendedProps.kind === 'lesson' && draggedEvent.extendedProps.status === 'BOOKED'}
              dateClick={(info) => {
                const seed = {
                  date: formatDate(info.date),
                  time: `${pad(info.date.getHours())}:${pad(info.date.getMinutes())}`,
                }
                if (resourceMode === 'simulators') {
                  openSimulatorBooking({ ...seed, simulatorId: info.resource?.id })
                } else {
                  openBooking({ ...seed, resourceId: info.resource?.id })
                }
              }}
              eventClick={(info) => {
                if (info.event.extendedProps.kind === 'lesson') setSelectedLessonId(info.event.id)
              }}
              eventDrop={(info) => {
                const lesson = allLessons.find((item) => item.id === info.event.id)
                const resourceId = info.event.getResources()[0]?.id
                if (!lesson || !resourceId || !updateLessonPlacement(lesson, info.event.startStr, resourceId)) info.revert()
              }}
              eventContent={(info) => {
                const kind = info.event.extendedProps.kind as string
                if (kind === 'simulator-availability' || kind === 'simulator-unavailable') return null
                if (kind === 'simulator-session') {
                  return (
                    <div className="calendar-simulator-content">
                      <strong>{info.event.title}</strong>
                      <span>Session {info.event.extendedProps.sessionNumber} of {info.event.extendedProps.totalSessions}</span>
                      <small className={`calendar-simulator-status calendar-simulator-status--${String(info.event.extendedProps.attendance).toLowerCase()}`}>{info.event.extendedProps.attendance}</small>
                      {info.event.extendedProps.supervisionRequired && <small className="calendar-simulator-supervision">Instructor supervision required</small>}
                    </div>
                  )
                }
                if (kind === 'buffer') return <div className="calendar-buffer-content"><span />{info.event.title}</div>
                if (kind === 'rto-duty') {
                  const learnerCount = info.event.extendedProps.learnerCount as number | undefined
                  const learnerSummary = learnerCount ? `${learnerCount} ${learnerCount === 1 ? 'learner' : 'learners'} · ` : ''
                  return <div className="calendar-special-event"><ShieldCheck size={14} /> RTO Duty <small>{learnerSummary}Instructor + car locked</small></div>
                }
                if (kind === 'maintenance') return <div className="calendar-special-event"><Wrench size={14} /> Maintenance</div>
                const lesson = allLessons.find((item) => item.id === info.event.id)
                return lesson ? (
                  <div className="calendar-lesson-content">
                    <strong>{info.event.title}</strong>
                    <LessonStatusBadge status={lesson.status} compact />
                    <span><Clock3 size={11} /> {info.timeText}</span>
                    <small><MapPin size={11} /> {lesson?.pickup === 'home' ? 'Home pick-up' : 'School pick-up'}</small>
                  </div>
                ) : null
              }}
              resourceOrder="title"
              resourceAreaHeaderContent="Resources"
            />
          </div>
          <p className="calendar-drag-hint">{resourceMode === 'simulators' ? 'Click an available simulator slot to book. Each simulator has capacity one.' : 'Drag a lesson to reassign it. Click an empty slot to book.'}</p>
        </section>
      </div>
      </>
      )}
      {bookingSeed && (
        <BookingDialog
          seed={bookingSeed}
          mode={resourceMode}
          learners={data.learners}
          vehicles={data.vehicles}
          instructors={data.instructors}
          packages={data.packages}
          lessons={allLessons}
          rtoBlocks={rtoBlocks}
          onClose={() => setBookingSeed(null)}
          onConflict={showConflict}
          onSave={(lesson) => {
            setAdditions((current) => [...current, lesson])
            audit({
              action: 'Lesson booked',
              entityType: 'lesson',
              entityId: lesson.id,
              entityLabel: `${lesson.learnerName} · ${lesson.date} ${lesson.start.slice(11, 16)}`,
              relatedEntityIds: [lesson.learnerId],
              before: null,
              after: {
                date: lesson.date,
                start: lesson.start,
                vehicleId: lesson.vehicleId,
                instructorId: lesson.instructorId,
                pickup: lesson.pickup,
                status: lesson.status,
              },
              reason: 'Lesson booked by officer in the calendar.',
            })
            setBookingSeed(null)
            setConflict(null)
          }}
        />
      )}

      {simulatorBookingSeed && (
        <SimulatorBookingDialog
          seed={simulatorBookingSeed}
          learners={data.learners}
          simulators={simulators}
          instructors={data.instructors}
          lessons={allLessons}
          sessions={simulatorSessions}
          rtoBlocks={rtoBlocks}
          onClose={() => setSimulatorBookingSeed(null)}
          onConflict={(info, context) => {
            setConflict({ ...info, simulatorContext: context })
            setSimulatorBookingSeed(null)
          }}
          onSave={(session) => {
            setSimulatorAdditions((current) => [...current, session])
            audit({
              action: 'Simulator session booked',
              entityType: 'simulator-session',
              entityId: session.id,
              entityLabel: `${session.learnerName} · Session ${session.sessionNumber}`,
              relatedEntityIds: [session.learnerId],
              before: null,
              after: { date: session.date, start: session.start, simulatorId: session.simulatorId, instructorId: session.instructorId },
              reason: 'Simulator session booked by officer in the calendar.',
            })
            setSimulatorBookingSeed(null)
            setConflict(null)
          }}
        />
      )}

      {simulatorSettingsOpen && (
        <SimulatorSettingsDialog
          simulators={simulators}
          onClose={() => setSimulatorSettingsOpen(false)}
          onSave={(updated) => {
            setSimulators(updated)
            setSimulatorSettingsOpen(false)
          }}
        />
      )}

      {activeLesson && (
        <LessonDrawer
          lesson={activeLesson}
          learner={activeLearner}
          vehicle={data.vehicles.find((item) => item.id === activeLesson.vehicleId)}
          instructor={data.instructors.find((item) => item.id === activeLesson.instructorId)}
          statusEvents={statusEvents.filter((event) => event.lessonId === activeLesson.id)}
          onClose={() => setSelectedLessonId(null)}
          onTransition={(targetStatus) => openLessonStatusDialog(activeLesson, targetStatus)}
        />
      )}

      {cancelLesson && cancelTargetStatus && (
        <section className="calendar-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeLessonStatusDialog()
        }}>
          <form className="calendar-cancel-dialog" role="dialog" aria-modal="true" aria-labelledby="calendar-cancel-title" onSubmit={(event) => {
            event.preventDefault()
            const result = transitionLesson(cancelLesson.id, cancelLesson.status, cancelTargetStatus, {
              actor: 'Officer · FirstGear team',
              reason: cancelReason,
              approvalReason,
              quotaImpact: cancelTargetStatus === 'CANCELLED' || cancelTargetStatus === 'NO_SHOW'
                ? statusQuotaConsumed ? 'CONSUMED' : 'NOT_CONSUMED'
                : 'NOT_APPLICABLE',
              entityLabel: `${cancelLesson.learnerName} · ${cancelLesson.date} ${cancelLesson.start}`,
              relatedEntityIds: [cancelLesson.learnerId],
            })
            if (!result.ok) {
              setStatusDialogError(result.error)
              return
            }
            closeLessonStatusDialog()
          }}>
            <button type="button" className="calendar-dialog-close" aria-label="Close status dialog" onClick={closeLessonStatusDialog}><X size={18} /></button>
            <div className="calendar-dialog-icon calendar-dialog-icon--warning"><Clock3 size={21} /></div>
            <p className="calendar-dialog-eyebrow">{cancelTargetStatus === 'NO_SHOW' ? 'Mark no-show' : cancelTargetStatus === 'CANCELLED' ? 'Cancel lesson' : 'Correct completed lesson'}</p>
            <h2 id="calendar-cancel-title">{cancelTargetStatus === 'NO_SHOW'
              ? `Mark ${cancelLesson.learnerName} as a no-show?`
              : cancelTargetStatus === 'CANCELLED'
                ? `Cancel ${cancelLesson.learnerName}’s lesson?`
                : `Reopen ${cancelLesson.learnerName}’s lesson?`}</h2>
            <p>{new Date(cancelLesson.start).toLocaleDateString('en-IN', { dateStyle: 'medium' })} at {formatClock(cancelLesson.start)} · turnaround buffer will be released.</p>
            {cancelTargetStatus === 'CANCELLED' && <div className={`calendar-cancellation-notice ${cancelUnderThreeHours ? 'is-urgent' : ''}`}>
              {cancelUnderThreeHours
                ? statusQuotaConsumed
                  ? 'Under 3 hours until lesson start. This package policy consumes one lesson from quota.'
                  : 'Under 3 hours until lesson start. This package policy does not consume quota.'
                : `This cancellation is outside the 3-hour window. ${cancelPackage?.lateCancellationConsumesQuota ? 'Quota will not be consumed.' : 'This package does not charge quota for late cancellation.'}`}
            </div>}
            {cancelTargetStatus === 'NO_SHOW' && <div className="calendar-cancellation-notice is-urgent">
              {statusQuotaConsumed ? 'This package policy consumes one lesson from quota for a no-show.' : 'This package policy does not consume quota for a no-show.'}
            </div>}
            {cancelTargetStatus === 'CANCELLED' || cancelTargetStatus === 'NO_SHOW' ? (
              <label className="calendar-form-field">Reason
                <textarea required value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} rows={3} maxLength={300} placeholder="Record the reason for this status change" />
              </label>
            ) : null}
            {cancelLesson.status === 'COMPLETED' && <label className="calendar-form-field">Approval reason
              <textarea required value={approvalReason} onChange={(event) => setApprovalReason(event.target.value)} rows={3} maxLength={300} placeholder="Why is this completed lesson being corrected?" />
            </label>}
            {statusDialogError && <p className="calendar-dialog-error" role="alert">{statusDialogError}</p>}
            <div className="calendar-dialog-actions">
              <button type="button" className="calendar-secondary-button" onClick={closeLessonStatusDialog}>Keep lesson</button>
              <button type="submit" className={cancelTargetStatus === 'BOOKED' ? 'calendar-primary-button' : 'calendar-danger-button'}>
                {cancelTargetStatus === 'NO_SHOW' ? 'Confirm no-show' : cancelTargetStatus === 'CANCELLED' ? 'Confirm cancellation' : 'Save correction'}
              </button>
            </div>
          </form>
        </section>
      )}
    </main>
  )
}

function BookingDialog({
  seed,
  mode,
  learners,
  vehicles,
  instructors,
  packages,
  lessons,
  rtoBlocks,
  onClose,
  onConflict,
  onSave,
}: {
  seed: BookingSeed
  mode: ResourceMode
  learners: MockLearner[]
  vehicles: MockVehicle[]
  instructors: MockInstructor[]
  packages: MockPackage[]
  lessons: CalendarLesson[]
  rtoBlocks: RtoDutyBlock[]
  onClose: () => void
  onConflict: (info: ConflictInfo) => void
  onSave: (lesson: CalendarLesson) => void
}) {
  const bookingId = useId()
  const [learnerId, setLearnerId] = useState(learners.find((learner) => learner.status === 'ENROLLED')?.id ?? learners[0]?.id ?? '')
  const [vehicleId, setVehicleId] = useState(seed.vehicleId ?? (seed.resourceId && mode === 'vehicles' ? seed.resourceId : vehicles.find((vehicle) => vehicle.status === 'AVAILABLE')?.id ?? vehicles[0]?.id ?? ''))
  const [instructorId, setInstructorId] = useState(seed.instructorId ?? (seed.resourceId && mode === 'instructors' ? seed.resourceId : instructors.find((instructor) => instructor.status === 'AVAILABLE')?.id ?? instructors[0]?.id ?? ''))
  const [pickup, setPickup] = useState<PickupType>('home')
  const [buffer, setBuffer] = useState(15)
  const [startTime, setStartTime] = useState(seed.time)
  const [conflictMessage, setConflictMessage] = useState('')
  const learner = learners.find((item) => item.id === learnerId)
  const vehicle = vehicles.find((item) => item.id === vehicleId)
  const duration = durationFor(learner, vehicle, packages)

  return (
    <section className="calendar-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <form className="calendar-booking-dialog" role="dialog" aria-modal="true" aria-labelledby="calendar-booking-title" onSubmit={(event) => {
        event.preventDefault()
        const lesson: CalendarLesson = {
          id: `calendar-booking-${bookingId.replace(/:/g, '')}`,
          learnerId,
          learnerName: learner?.name ?? 'Learner',
          vehicleId,
          instructorId,
          date: seed.date,
          start: dateTime(seed.date, startTime),
          durationMinutes: duration,
          bufferMinutes: buffer,
          pickup,
          status: 'BOOKED',
        }
        const conflict = findConflict(lesson, lessons, vehicles, instructors, undefined, rtoBlocks)
        if (conflict) {
          setConflictMessage(`${conflict.title}. ${conflict.description}`)
          onConflict(conflict)
          return
        }
        onSave(lesson)
      }}>
        <header className="calendar-dialog-header">
          <div>
            <p className="calendar-dialog-eyebrow">New lesson</p>
            <h2 id="calendar-booking-title">Book a lesson</h2>
          </div>
          <button type="button" className="calendar-dialog-close" aria-label="Close booking dialog" onClick={onClose}><X size={18} /></button>
        </header>
        <label className="calendar-form-field">Learner
          <select required value={learnerId} onChange={(event) => setLearnerId(event.target.value)}>
            {learners.filter((item) => item.status === 'ENROLLED' || item.status === 'TRIAL').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <div className="calendar-form-grid">
          <label className="calendar-form-field">Vehicle
            <select required value={vehicleId} onChange={(event) => setVehicleId(event.target.value)}>
              {vehicles.map((item) => <option key={item.id} value={item.id}>{item.type === 'CAR' ? 'Car' : 'Scooter'} {item.id.split('-')[1]} · {item.model}</option>)}
            </select>
          </label>
          <label className="calendar-form-field">Instructor
            <select required value={instructorId} onChange={(event) => setInstructorId(event.target.value)}>
              {instructors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        </div>
        <div className="calendar-form-grid calendar-form-grid--three">
          <label className="calendar-form-field">Date<input type="date" value={seed.date} readOnly /></label>
          <label className="calendar-form-field">Start time<input type="time" min="06:00" max="19:00" required value={startTime} onChange={(event) => setStartTime(event.target.value)} /></label>
          <label className="calendar-form-field">Pick-up
            <select value={pickup} onChange={(event) => setPickup(event.target.value as PickupType)}>
              <option value="home">Home</option><option value="school">School</option>
            </select>
          </label>
        </div>
        <div className="calendar-form-grid">
          <label className="calendar-form-field">Turnaround buffer
            <select value={buffer} onChange={(event) => setBuffer(Number(event.target.value))}>
              <option value={15}>15 minutes</option><option value={30}>30 minutes</option>
            </select>
          </label>
          <div className="calendar-duration-summary"><Clock3 size={16} /><span>{duration} min lesson</span><small>{duration} min, then {buffer} min turnaround</small></div>
        </div>
        {conflictMessage && <p className="calendar-dialog-error" role="alert">{conflictMessage}</p>}
        <footer className="calendar-dialog-actions">
          <button type="button" className="calendar-secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="calendar-primary-button"><CalendarDays size={16} /> Book lesson</button>
        </footer>
      </form>
    </section>
  )
}

function LessonDrawer({
  lesson,
  learner,
  vehicle,
  instructor,
  statusEvents,
  onClose,
  onTransition,
}: {
  lesson: CalendarLesson
  learner?: MockLearner
  vehicle?: MockVehicle
  instructor?: MockInstructor
  statusEvents: LessonStatusEvent[]
  onClose: () => void
  onTransition: (status: LessonStatus) => void
}) {
  const officerTransitions = getValidLessonTransitions(lesson.status).filter((status) =>
    status === 'CANCELLED' || status === 'NO_SHOW' || (lesson.status === 'COMPLETED' && status === 'BOOKED'),
  )
  return (
    <section className="calendar-drawer-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <aside className="calendar-lesson-drawer" role="dialog" aria-modal="true" aria-labelledby="calendar-lesson-title">
        <header className="calendar-drawer-header">
          <div><p className="calendar-dialog-eyebrow">Lesson details</p><h2 id="calendar-lesson-title">{lesson.learnerName}</h2></div>
          <button type="button" className="calendar-dialog-close" aria-label="Close lesson details" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="calendar-lesson-status"><LessonStatusBadge status={lesson.status} /></div>
        <div className="calendar-drawer-time"><CalendarDays size={18} /><div><strong>{new Date(`${lesson.date}T12:00:00`).toLocaleDateString('en-IN', { dateStyle: 'full' })}</strong><span>{formatClock(lesson.start)} – {formatClock(addMinutes(lesson.start, lesson.durationMinutes))}</span></div></div>
        <div className="calendar-drawer-details">
          <div><Car size={17} /><span>Vehicle</span><strong>{vehicle ? `${vehicle.type === 'CAR' ? 'Car' : 'Scooter'} ${vehicle.id.split('-')[1]} · ${vehicle.model}` : 'Not assigned'}</strong></div>
          <div><UserRound size={17} /><span>Instructor</span><strong>{instructor?.name ?? 'Not assigned'}</strong></div>
          <div><MapPin size={17} /><span>Pick-up</span><strong>{lesson.pickup === 'home' ? 'Home pick-up' : 'School pick-up'}</strong></div>
          <div><Clock3 size={17} /><span>Turnaround</span><strong>{lesson.bufferMinutes} minutes</strong></div>
          <div><Bike size={17} /><span>Course</span><strong>{learner?.packageId.replaceAll('-', ' ') ?? 'Course details unavailable'}</strong></div>
        </div>
        <section className="calendar-status-history" aria-label="Lesson status history">
          <h3>Status history</h3>
          {statusEvents.length ? [...statusEvents].reverse().map((entry) => (
            <article key={entry.id}>
              <div><LessonStatusBadge status={entry.toStatus} compact /><time>{new Date(entry.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time></div>
              <p>{entry.actor}{entry.reason ? ` · ${entry.reason}` : ''}</p>
              {entry.approvalReason && <small>Approval: {entry.approvalReason}</small>}
              {entry.quotaImpact !== 'NOT_APPLICABLE' && <small>Quota impact: {entry.quotaImpact === 'CONSUMED' ? '1 lesson consumed' : 'No lesson consumed'}</small>}
            </article>
          )) : <p>No status changes recorded.</p>}
        </section>
        <div className="calendar-drawer-actions">
          <button type="button" className="calendar-secondary-button" onClick={onClose}>Done</button>
          {officerTransitions.map((status) => (
            <button type="button" key={status} className="calendar-danger-button" onClick={() => onTransition(status)}>
              {status === 'NO_SHOW' ? 'Mark no-show' : status === 'CANCELLED' ? 'Cancel lesson' : 'Reopen lesson'}
            </button>
          ))}
        </div>
      </aside>
    </section>
  )
}

export default OfficerCalendarPage
