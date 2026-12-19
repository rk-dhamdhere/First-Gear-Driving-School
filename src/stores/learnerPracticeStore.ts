import { create } from 'zustand'

export interface QuizAttempt {
  id: string
  learnerId: string
  title: string
  score: number
  total: number
  completedAt: string
}

export interface SimulatorBooking {
  id: string
  learnerId: string
  sessionNumber: number
  simulatorId: string
  simulatorName: string
  date: string
  startTime: string
  durationMinutes: number
  status: 'Booked'
  createdAt: string
}

interface LearnerPracticeStore {
  quizAttempts: QuizAttempt[]
  simulatorBookings: SimulatorBooking[]
  saveQuizAttempt: (attempt: QuizAttempt) => void
  bookSimulatorSession: (booking: SimulatorBooking) => boolean
}

function minutesOfDay(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export const useLearnerPracticeStore = create<LearnerPracticeStore>((set, get) => ({
  quizAttempts: [],
  simulatorBookings: [],
  saveQuizAttempt: (attempt) => set((state) => ({
    quizAttempts: [attempt, ...state.quizAttempts],
  })),
  bookSimulatorSession: (booking) => {
    const requestedStart = minutesOfDay(booking.startTime)
    const overlapsExisting = get().simulatorBookings.some((session) => {
      if (session.date !== booking.date) return false
      const sessionStart = minutesOfDay(session.startTime)
      const overlapsTime = requestedStart < sessionStart + session.durationMinutes
        && sessionStart < requestedStart + booking.durationMinutes
      return overlapsTime && (session.simulatorId === booking.simulatorId || session.learnerId === booking.learnerId)
    })
    if (overlapsExisting) return false
    set((state) => ({ simulatorBookings: [booking, ...state.simulatorBookings] }))
    return true
  },
}))
