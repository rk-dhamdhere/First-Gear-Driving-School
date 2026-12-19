import { create } from 'zustand'

export interface LearnerPassportRecord {
  consentedAt: string | null
  linkToken: string | null
  expiresAt: string | null
  revokedAt: string | null
}

interface LearnerPassportStore {
  records: Record<string, LearnerPassportRecord>
  setConsent: (learnerId: string, consented: boolean) => void
  createLink: (learnerId: string) => void
  revokeLink: (learnerId: string) => void
}

const emptyRecord: LearnerPassportRecord = {
  consentedAt: null,
  linkToken: null,
  expiresAt: null,
  revokedAt: null,
}

export const useLearnerPassportStore = create<LearnerPassportStore>((set) => ({
  records: {},
  setConsent: (learnerId, consented) => set((state) => {
    const current = state.records[learnerId] ?? emptyRecord
    return {
      records: {
        ...state.records,
        [learnerId]: {
          ...current,
          consentedAt: consented ? current.consentedAt ?? new Date().toISOString() : null,
          revokedAt: consented ? current.revokedAt : current.linkToken ? new Date().toISOString() : current.revokedAt,
        },
      },
    }
  }),
  createLink: (learnerId) => set((state) => {
    const current = state.records[learnerId] ?? emptyRecord
    if (!current.consentedAt) return state
    const now = new Date()
    const expires = new Date(now)
    expires.setDate(expires.getDate() + 30)
    return {
      records: {
        ...state.records,
        [learnerId]: {
          ...current,
          linkToken: crypto.randomUUID(),
          expiresAt: expires.toISOString(),
          revokedAt: null,
        },
      },
    }
  }),
  revokeLink: (learnerId) => set((state) => {
    const current = state.records[learnerId] ?? emptyRecord
    if (!current.linkToken || current.revokedAt) return state
    return {
      records: {
        ...state.records,
        [learnerId]: { ...current, revokedAt: new Date().toISOString() },
      },
    }
  }),
}))
