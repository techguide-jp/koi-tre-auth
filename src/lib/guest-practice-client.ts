import { guestAdventure } from './guest-practice'
import type { Adventure } from './adventure'
import type { PracticeSession } from './practice'
import { canMeasureReferral } from './analytics'
import { auth } from './firebaseConfig'

export async function guestFetch(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  if (init.method === 'POST') {
    headers.set('x-koi-measurement', (await canMeasureReferral()) ? 'external' : 'excluded')
    if (auth?.currentUser) {
      try {
        headers.set('authorization', 'Bearer ' + (await auth.currentUser.getIdToken()))
      } catch {
        // 計測用の認証確認に失敗しても、登録不要の体験を妨げない。
        headers.set('x-koi-measurement', 'excluded')
      }
    }
  }
  if (init.body) headers.set('content-type', 'application/json')
  const response = await fetch(url, { ...init, headers, credentials: 'same-origin' })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw Error(body?.message || '体験の通信に失敗しました。もう一度お試しください。')
  }
  return response
}
export async function startGuestPractice(adventure: Adventure) {
  if (!guestAdventure(adventure)) throw Error('体験できる場面ではありません。')
  const response = await guestFetch('/api/guest/practices', {
    method: 'POST',
    body: JSON.stringify({ id: crypto.randomUUID(), sceneId: 'adventure', adventure })
  })
  return (await response.json()) as PracticeSession
}
