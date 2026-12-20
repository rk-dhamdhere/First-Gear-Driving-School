import { mockLearners } from '@/mocks/data'

export interface LearnerLoginAccount {
  phone: string
  learnerId: string
  type: 'learner' | 'parent'
  authorizedLearnerIds: string[]
}

const linkedParentAccounts: LearnerLoginAccount[] = [
  { phone: '9888810016', learnerId: 'learner-017', type: 'parent', authorizedLearnerIds: ['learner-017'] },
]

export function learnerPhoneForIndex(index: number) {
  return String(9000010000 + index)
}

export function learnerPhoneForId(learnerId: string) {
  const index = mockLearners.findIndex((learner) => learner.id === learnerId)
  return index < 0 ? '' : learnerPhoneForIndex(index)
}

export function findLearnerLoginAccount(phone: string): LearnerLoginAccount | undefined {
  const digits = phone.replace(/\D/g, '')
  const parentAccount = linkedParentAccounts.find((account) => account.phone === digits)
  if (parentAccount) return parentAccount

  const learnerIndex = mockLearners.findIndex((_, index) => learnerPhoneForIndex(index) === digits)
  const learner = mockLearners[learnerIndex]
  return learner
    ? { phone: digits, learnerId: learner.id, type: 'learner', authorizedLearnerIds: [learner.id] }
    : undefined
}

export const learnerLoginDemo = {
  adultLearnerPhone: learnerPhoneForIndex(0),
  linkedParentPhone: linkedParentAccounts[0].phone,
}
