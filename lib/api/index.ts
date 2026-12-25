'use client'

import { authenticatedBrowserFetch } from './browser-auth'

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export class ApiRequestError extends ApiError {
  constructor(
    message: string,
    status: number,
    public readonly data?: Record<string, unknown>
  ) {
    super(message, status, data)
    this.name = 'ApiRequestError'
  }
}

interface ApiEnvelope<T> {
  success?: boolean
  message?: string
  data?: T
  errors?: unknown
}

export function unwrapApiPayload<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'success' in payload && 'data' in payload) {
    return (payload as ApiEnvelope<T>).data as T
  }
  return payload as T
}

export async function apiRequest<T>(
  endpoint: string,
  method = 'GET',
  data?: unknown,
  options: { suppressUnauthorizedRedirect?: boolean; signal?: AbortSignal } = {}
): Promise<T> {
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`
  const response = await authenticatedBrowserFetch(`/api${path}`, {
    method,
    signal: options.signal,
    body: data instanceof FormData ? data : JSON.stringify(data),
  })

  let payload: ApiEnvelope<T> | null = null
  if (response.status !== 204) {
    payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null
  }

  if (!response.ok) {
    const error = new ApiRequestError(
      payload?.message || `请求失败 (${response.status})`,
      response.status,
      payload as Record<string, unknown> | undefined
    )
    if (
      response.status === 401 &&
      !options.suppressUnauthorizedRedirect &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent('chat:unauthorized'))
    }
    throw error
  }

  return unwrapApiPayload<T>(payload)
}

export const get = <T>(endpoint: string): Promise<T> => apiRequest<T>(endpoint)
export const post = <T>(endpoint: string, data?: unknown): Promise<T> =>
  apiRequest<T>(endpoint, 'POST', data)
export const put = <T>(endpoint: string, data?: unknown): Promise<T> =>
  apiRequest<T>(endpoint, 'PUT', data)
export const patch = <T>(endpoint: string, data?: unknown): Promise<T> =>
  apiRequest<T>(endpoint, 'PATCH', data)
export const del = <T>(endpoint: string, data?: unknown): Promise<T> =>
  apiRequest<T>(endpoint, 'DELETE', data)
