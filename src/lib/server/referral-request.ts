import { error, isHttpError, type RequestEvent } from '@sveltejs/kit'
import type { DecodedIdToken } from 'firebase-admin/auth'
import { referralStatuses, type ReferralInput } from '$lib/referral'
import { getBearerToken, requireFirebaseUser } from './request-auth'
import { isKnowledgeAdmin } from './knowledge-admin-auth'

export const referralsEnabled = () => process.env.REFERRALS_ENABLED === 'true'
export const referralPortalEnabled = () =>
  referralsEnabled() && (process.env.REFERRAL_AUTH_SECRET?.trim().length ?? 0) >= 32
export function requireReferralPortal() {
  if (!referralPortalEnabled()) throw error(503, '紹介元の登録と特典の受付を停止しています。')
}
export function referralName(value: unknown, max = 100) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > max ||
    /[<>]/.test(value) ||
    Array.from(value).some((c) => c.charCodeAt(0) < 32)
  )
    throw error(400, '名前の長さと入力内容を確認してください。')
  return value.trim()
}
export const referralCookie = 'koi_referral'
export const validReferralId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9-]{36}$/.test(v)
export function requireReferralOrigin(event: Pick<RequestEvent, 'request' | 'url'>) {
  if (event.request.headers.get('origin') !== event.url.origin)
    throw error(403, '同じサイトの画面から操作してください。')
}
export async function readReferralBody(request: Request) {
  if (Number(request.headers.get('content-length')) > 8000) throw error(413, '入力が長すぎます。')
  const text = await request.text()
  if (text.length > 8000) throw error(413, '入力が長すぎます。')
  try {
    const value = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value))
      return value as Record<string, unknown>
  } catch {
    /* 内容をエラーへ展開しない。 */
  }
  throw error(400, '入力内容を確認してください。')
}
export function referralInput(body: Record<string, unknown>): ReferralInput {
  const field = (key: string, max: number, required = false) => {
    const value = body[key]
    if (
      typeof value !== 'string' ||
      value.trim().length > max ||
      (required && !value.trim()) ||
      /[<>]/.test(value) ||
      Array.from(value).some((c) => c.charCodeAt(0) < 32 && ![9, 10, 13].includes(c.charCodeAt(0)))
    )
      throw error(400, '名前・案内文・メモの長さと内容を確認してください。')
    return value.trim()
  }
  if (!referralStatuses.includes(body.status as ReferralInput['status']))
    throw error(400, '公開状態を確認してください。')
  return {
    name: field('name', 100, true),
    publicName: field('publicName', 100, true),
    message: field('message', 400),
    memo: field('memo', 1000),
    status: body.status as ReferralInput['status']
  }
}
export function referralPeriod(value: string | null): 7 | 30 {
  if (value === null || value === '30') return 30
  if (value === '7') return 7
  throw error(400, '期間は7日・30日から選んでください。')
}
export async function referralOperation<T>(run: () => Promise<T>) {
  try {
    return await run()
  } catch (cause) {
    if (isHttpError(cause)) throw cause
    console.warn('紹介情報の処理を完了できませんでした。')
    throw error(503, '紹介情報を取得・保存できませんでした。時間をおいて再度お試しください。')
  }
}
export function referralDataEnvironment() {
  return (
    process.env.VERCEL_ENV === 'production' ||
    (!process.env.VERCEL_ENV &&
      process.env.NODE_ENV !== 'production' &&
      process.env.FIREBASE_PROJECT_ID?.startsWith('demo-') &&
      process.env.REFERRALS_TEST_MODE === 'true')
  )
}

export async function referralCollectionAllowed(request: Request, verifiedActor?: DecodedIdToken) {
  if (!referralDataEnvironment() || !referralsEnabled()) return false
  if (request.headers.get('x-koi-measurement') !== 'external') return false
  const actor =
    verifiedActor ?? (getBearerToken(request) ? await requireFirebaseUser(request) : null)
  return !actor || !isKnowledgeAdmin(actor.uid, actor)
}

export async function referralPracticeDecision(request: Request, actor?: DecodedIdToken) {
  if (!referralDataEnvironment()) return 'skip'
  try {
    return (await referralCollectionAllowed(request, actor)) ? 'record' : 'close'
  } catch {
    // ゲストの認証確認に失敗しても会話は保存し、その時の利用を後日さかのぼって数えない。
    return 'close'
  }
}
