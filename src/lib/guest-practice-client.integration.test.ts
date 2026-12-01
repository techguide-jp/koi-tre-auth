import { afterEach, expect, it, vi } from 'vitest'
vi.mock('./analytics', () => ({ canMeasureReferral: async () => true }))
vi.mock('./firebaseConfig', () => ({
  auth: {
    currentUser: {
      getIdToken: async () => {
        throw Error('offline')
      }
    }
  }
}))
import { guestFetch } from './guest-practice-client'
afterEach(() => vi.unstubAllGlobals())

it('計測用の認証確認が失敗しても、登録不要の体験を除外扱いで継続する', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response('{}'))
  vi.stubGlobal('fetch', fetch)
  expect((await guestFetch('/api/guest/practices', { method: 'POST', body: '{}' })).ok).toBe(true)
  const init = fetch.mock.calls[0][1] as RequestInit
  const headers = new Headers(init.headers)
  expect(headers.get('x-koi-measurement')).toBe('excluded')
  expect(headers.has('authorization')).toBe(false)
})
