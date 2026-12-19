import { create } from 'zustand'
import type { LearnerLoginAccount } from '@/lib/learnerAccounts'

type ViewingProfile = 'account' | 'learner'

interface LearnerPortalStore {
  account: LearnerLoginAccount | null
  viewingProfile: ViewingProfile
  adultConsentByLearner: Record<string, string>
  signIn: (account: LearnerLoginAccount) => void
  setViewingProfile: (profile: ViewingProfile) => void
  acceptAdultConsent: (learnerId: string) => void
}

export const useLearnerPortalStore = create<LearnerPortalStore>((set) => ({
  account: null,
  viewingProfile: 'learner',
  adultConsentByLearner: {},
  signIn: (account) => set({
    account,
    viewingProfile: account.type === 'parent' ? 'account' : 'learner',
  }),
  setViewingProfile: (viewingProfile) => set({ viewingProfile }),
  acceptAdultConsent: (learnerId) => set((state) => ({
    adultConsentByLearner: {
      ...state.adultConsentByLearner,
      [learnerId]: new Date().toISOString(),
    },
  })),
}))
