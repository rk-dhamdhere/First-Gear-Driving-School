import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { DemoRole } from '@/lib/roles'
import type { SessionUser } from '@/types/domain'

const workspaces: Record<SessionUser['role'], DemoRole> = {
  OWNER: 'owner', OFFICER: 'officer', INSTRUCTOR: 'instructor', LEARNER: 'learner', PARENT: 'learner',
}

interface RoleStore {
  token: string | null
  user: SessionUser | null
  /** The signed-in user's workspace. The server decides the role and checks it on every call. */
  activeRole: DemoRole | null
  signIn: (token: string, user: SessionUser) => void
  signOut: () => void
}

// sessionStorage: the session ends with the tab, and each tab can hold a different login.
export const useRoleStore = create<RoleStore>()(persist((set) => ({
  token: null,
  user: null,
  activeRole: null,
  signIn: (token, user) => set({ token, user, activeRole: workspaces[user.role] }),
  signOut: () => set({ token: null, user: null, activeRole: null }),
}), { name: 'firstgear-session', storage: createJSONStorage(() => sessionStorage) }))
