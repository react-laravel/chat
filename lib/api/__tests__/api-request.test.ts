import { afterEach, expect, it, vi } from 'vitest'
import { apiRequest } from '../index'

afterEach(() => {
  document.cookie = 'XSRF-TOKEN=; Max-Age=0; Path=/'
  vi.unstubAllGlobals()
})

it('refreshes a stale CSRF cookie and retries the same upload with the new token', async () => {
  document.cookie = 'XSRF-TOKEN=old; Path=/'
  const file = new FormData()
  file.append('file', new File(['hello'], 'note.txt'))
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 419 }))
    .mockImplementationOnce(async () => {
      document.cookie = 'XSRF-TOKEN=fresh; Path=/'
      return new Response(null, { status: 204 })
    })
    .mockResolvedValueOnce(Response.json({ success: true, data: { id: 42 } }))
  vi.stubGlobal('fetch', fetchMock)

  const path = '/chat/rooms/1/attachments'
  await expect(apiRequest(path, 'POST', file)).resolves.toEqual({ id: 42 })
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    `/api${path}`,
    '/sanctum/csrf-cookie',
    `/api${path}`,
  ])
  const first = fetchMock.mock.calls[0][1]!
  const retry = fetchMock.mock.calls[2][1]!
  expect(new Headers(first.headers).get('X-XSRF-TOKEN')).toBe('old')
  expect(new Headers(retry.headers).get('X-XSRF-TOKEN')).toBe('fresh')
  expect(new Headers(retry.headers).has('Content-Type')).toBe(false)
  expect(retry.body).toBe(file)
})

it('returns the final error if the server still rejects the refreshed token', async () => {
  document.cookie = 'XSRF-TOKEN=old; Path=/'
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 419 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ message: 'Session expired' }, { status: 419 }))
  vi.stubGlobal('fetch', fetchMock)

  await expect(apiRequest('/chat/rooms/1/read', 'PUT', { message_id: 42 })).rejects.toMatchObject({
    status: 419,
    message: 'Session expired',
  })
  expect(fetchMock).toHaveBeenCalledTimes(3)
})
