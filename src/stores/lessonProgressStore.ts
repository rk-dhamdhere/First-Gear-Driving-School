import { create } from 'zustand'

export interface SharedLessonSkill {
  id: string
  label: string
  rating: number
}

export interface SharedLessonProgress {
  lessonId: string
  learnerId: string
  date: string
  instructorId: string
  skills: SharedLessonSkill[]
  publicNote: string
  submittedAt: string
}

type SharedLessonProgressInput = Omit<SharedLessonProgress, 'submittedAt'>

interface LessonProgressStore {
  scorecards: Partial<Record<string, SharedLessonProgress>>
  saveSharedScorecard: (scorecard: SharedLessonProgressInput) => void
}

export const useLessonProgressStore = create<LessonProgressStore>((set) => ({
  scorecards: {},
  saveSharedScorecard: (scorecard) => set((state) => ({
    scorecards: {
      ...state.scorecards,
      [scorecard.lessonId]: { ...scorecard, submittedAt: new Date().toISOString() },
    },
  })),
}))
