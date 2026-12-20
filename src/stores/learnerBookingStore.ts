import { create } from 'zustand'
import { recordAudit } from '@/stores/auditStore'
import type { MockLesson } from '@/mocks/types'

export type LessonPickupChoice = 'HOME' | 'SCHOOL'

export interface LearnerWaitlistRequest {
  id: string
  learnerId: string
  date: string
  startTime: string
  createdAt: string
}

interface LearnerBookingStore {
  bookings: MockLesson[]
  lessonOverrides: Partial<Record<string, MockLesson>>
  pickupChoices: Partial<Record<string, LessonPickupChoice>>
  waitlistRequests: LearnerWaitlistRequest[]
  addBooking: (lesson: MockLesson, pickup: LessonPickupChoice) => void
  addBookings: (lessons: MockLesson[], pickup: LessonPickupChoice) => void
  rescheduleLesson: (lesson: MockLesson, previousLesson?: MockLesson) => void
  joinWaitlist: (request: LearnerWaitlistRequest) => boolean
}

export const useLearnerBookingStore = create<LearnerBookingStore>((set, get) => ({
  bookings: [],
  lessonOverrides: {},
  pickupChoices: {},
  waitlistRequests: [],
  addBooking: (lesson, pickup) => {
    recordAudit({
      action: 'Lesson booked',
      entityType: 'lesson',
      entityId: lesson.id,
      entityLabel: `Lesson · ${lesson.date} ${lesson.startTime}`,
      relatedEntityIds: [lesson.learnerId],
      before: null,
      after: {
        status: lesson.status,
        date: lesson.date,
        startTime: lesson.startTime,
        durationMinutes: lesson.durationMinutes,
        instructorId: lesson.instructorId,
        vehicleId: lesson.vehicleId,
        pickup,
      },
      reason: 'Learner booked a lesson.',
    })
    set((state) => ({
      bookings: [...state.bookings, lesson],
      pickupChoices: { ...state.pickupChoices, [lesson.id]: pickup },
    }))
  },
  addBookings: (lessons, pickup) => {
    lessons.forEach((lesson) => recordAudit({
      action: 'Recurring lesson booked',
      entityType: 'lesson',
      entityId: lesson.id,
      entityLabel: `Lesson · ${lesson.date} ${lesson.startTime}`,
      relatedEntityIds: [lesson.learnerId],
      before: null,
      after: {
        status: lesson.status,
        date: lesson.date,
        startTime: lesson.startTime,
        durationMinutes: lesson.durationMinutes,
        instructorId: lesson.instructorId,
        vehicleId: lesson.vehicleId,
        pickup,
      },
      reason: 'Learner booked a recurring lesson.',
    }))
    set((state) => ({
      bookings: [...state.bookings, ...lessons],
      pickupChoices: {
        ...state.pickupChoices,
        ...Object.fromEntries(lessons.map((lesson) => [lesson.id, pickup])),
      },
    }))
  },
  rescheduleLesson: (lesson, previousLesson) => {
    const state = get()
    const previous = previousLesson
      ?? state.bookings.find((booking) => booking.id === lesson.id)
      ?? state.lessonOverrides[lesson.id]
    recordAudit({
      action: 'Lesson rescheduled',
      entityType: 'lesson',
      entityId: lesson.id,
      entityLabel: `Lesson · ${lesson.date} ${lesson.startTime}`,
      relatedEntityIds: [lesson.learnerId],
      before: previous ? { date: previous.date, startTime: previous.startTime } : null,
      after: { date: lesson.date, startTime: lesson.startTime },
      reason: 'Learner rescheduled a lesson.',
    })
    const isNewBooking = state.bookings.some((booking) => booking.id === lesson.id)
    set((current) => isNewBooking
      ? { bookings: current.bookings.map((booking) => booking.id === lesson.id ? lesson : booking) }
      : { lessonOverrides: { ...current.lessonOverrides, [lesson.id]: lesson } })
  },
  joinWaitlist: (request) => {
    const alreadyJoined = get().waitlistRequests.some((entry) =>
      entry.learnerId === request.learnerId
      && entry.date === request.date
      && entry.startTime === request.startTime,
    )
    if (alreadyJoined) return false
    set((state) => ({ waitlistRequests: [...state.waitlistRequests, request] }))
    recordAudit({
      action: 'Joined lesson waitlist',
      entityType: 'learner',
      entityId: request.learnerId,
      entityLabel: `Learner ${request.learnerId}`,
      before: null,
      after: { date: request.date, startTime: request.startTime },
      reason: 'Learner joined the waitlist for a full lesson slot.',
    })
    return true
  },
}))
