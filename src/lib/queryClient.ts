import { MutationCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/http'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'
import { useRoleStore } from '@/stores/roleStore'

export const queryClient: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A refusal (4xx) stays a refusal. Only network and server errors are worth a retry.
      retry: (failures, error) => failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
  // Any write may change any screen, and a 409 means ours is out of date.
  // Not the cancel preview: the server refuses it once the booking is cancelled.
  mutationCache: new MutationCache({ onSettled: () => { void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'cancel-preview' }) } }),
})

// Another login must never see what the previous one loaded.
useRoleStore.subscribe((state, previous) => {
  if (state.token === previous.token) return
  queryClient.clear()
  useLearnerPortalStore.getState().signIn(null)
})
