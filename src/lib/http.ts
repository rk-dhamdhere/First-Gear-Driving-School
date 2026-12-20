import { useRoleStore } from '@/stores/roleStore'
import type { Slot } from '@/types/domain'

export const server = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000').replace(/\/+$/, '')
export const apiBase = `${server}/api/v1`

export class ApiError extends Error {
  readonly status: number
  readonly retryAfter: number | null
  /** Free times the server offers instead, when a booking clashes. */
  readonly alternatives: Slot[]

  constructor(status: number, message: string, retryAfter: number | null = null, alternatives: Slot[] = []) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter
    this.alternatives = alternatives
  }
}

type Query = Record<string, string | number | boolean | null | undefined>

function validationMessage(details: unknown): string {
  if (!Array.isArray(details)) return ''
  return details
    .map(({ loc, msg }: { loc?: (string | number)[]; msg?: string }) => `${String(loc?.at(-1) ?? '').replaceAll('_', ' ')}: ${msg ?? ''}`)
    .join('. ')
}

async function send<T>(method: string, path: string, body?: unknown, query: Query = {}, asFile = false): Promise<T> {
  const url = new URL(apiBase + path)
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined) url.searchParams.set(key, String(value))
  }
  const { token } = useRoleStore.getState()
  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Could not reach the FirstGear server. Check your connection and try again.')
  }
  if (response.status === 204) return undefined as T
  if (response.ok && asFile) return await response.blob() as T
  const data = await response.json().catch(() => null)
  if (response.ok) return data as T
  // Only if the session is still the one that was refused.
  if (response.status === 401 && token && useRoleStore.getState().token === token) useRoleStore.getState().signOut()
  const details = data?.details ?? data?.error?.details
  const message = (response.status === 422 && validationMessage(details)) || data?.message || `The server answered with error ${response.status}.`
  throw new ApiError(response.status, message, Number(response.headers.get('Retry-After')) || null, data?.alternatives ?? data?.error?.alternatives)
}

export const get = <T>(path: string, query?: Query) => send<T>('GET', path, undefined, query)
export const download = (path: string, query?: Query) => send<Blob>('GET', path, undefined, query, true)
export const post = <T>(path: string, body?: unknown, query?: Query) => send<T>('POST', path, body, query)
export const put = <T>(path: string, body: unknown) => send<T>('PUT', path, body)
export const patch = <T>(path: string, body?: unknown) => send<T>('PATCH', path, body)
export const del = (path: string) => send<void>('DELETE', path)

/** Reads every page of a list. */
export async function getAll<T>(path: string, limit: number, query: Query = {}): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const page = await get<T[] | { items: T[] }>(path, { ...query, limit, offset: rows.length })
    const items = Array.isArray(page) ? page : page.items
    rows.push(...items)
    if (items.length < limit) return rows
  }
}

export function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.'
