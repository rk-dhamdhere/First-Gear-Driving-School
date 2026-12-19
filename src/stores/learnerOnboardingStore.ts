import { create } from 'zustand'

export type OnboardingDocumentKey = 'idProof' | 'addressProof' | 'photo'

export interface LearnerOnboardingSubmission {
  fileNames: Record<OnboardingDocumentKey, string>
  submittedAt: string
  signatureSubmitted: boolean
}

interface LearnerOnboardingStore {
  submissions: Record<string, LearnerOnboardingSubmission>
  submitOnboarding: (learnerId: string, fileNames: Record<OnboardingDocumentKey, string>) => void
  resetOnboarding: (learnerId: string) => void
}

export const useLearnerOnboardingStore = create<LearnerOnboardingStore>((set) => ({
  submissions: {},
  submitOnboarding: (learnerId, fileNames) => set((state) => ({
    submissions: {
      ...state.submissions,
      [learnerId]: {
        fileNames,
        submittedAt: new Date().toISOString(),
        signatureSubmitted: true,
      },
    },
  })),
  resetOnboarding: (learnerId) => set((state) => {
    const submissions = { ...state.submissions }
    delete submissions[learnerId]
    return { submissions }
  }),
}))
