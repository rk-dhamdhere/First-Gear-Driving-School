import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Learner } from '@/types/domain'

type ViewingProfile = 'account' | 'learner'

export interface LearnerLoginAccount {
  phone: string
  learnerId: string
  type: 'learner' | 'parent'
  authorizedLearnerIds: string[]
  learners: Pick<Learner, 'id' | 'name'>[]
}

interface LearnerPortalStore {
  account: LearnerLoginAccount | null
  viewingProfile: ViewingProfile
  signIn: (account: LearnerLoginAccount | null) => void
  viewAccount: () => void
  viewLearner: (learnerId: string) => void
}

export const useLearnerPortalStore = create<LearnerPortalStore>()(persist((set) => ({
  account: null,
  viewingProfile: 'learner',
  signIn: (account) => set({ account, viewingProfile: account?.type === 'parent' ? 'account' : 'learner' }),
  viewAccount: () => set({ viewingProfile: 'account' }),
  viewLearner: (learnerId) => set((state) => ({
    account: state.account && { ...state.account, learnerId },
    viewingProfile: 'learner',
  })),
}), { name: 'firstgear-learner-account', storage: createJSONStorage(() => sessionStorage) }))
