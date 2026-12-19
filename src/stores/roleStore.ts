import { create } from 'zustand'
import type { DemoRole } from '@/lib/roles'

interface RoleStore {
  activeRole: DemoRole
  setActiveRole: (role: DemoRole) => void
}

export const useRoleStore = create<RoleStore>((set) => ({
  activeRole: 'officer',
  setActiveRole: (activeRole) => set({ activeRole }),
}))
