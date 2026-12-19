import { create } from 'zustand'

export type DevPageState = 'normal' | 'loading' | 'empty' | 'error' | 'conflict' | 'permission-denied'

interface DevPageStateStore {
  state: DevPageState
  setState: (state: DevPageState) => void
}

export const useDevPageStateStore = create<DevPageStateStore>((set) => ({
  state: 'normal',
  setState: (state) => set({ state }),
}))
