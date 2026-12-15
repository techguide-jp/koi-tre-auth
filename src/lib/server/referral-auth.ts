import { createHmac, randomInt, randomUUID } from 'node:crypto'
import { error } from '@sveltejs/kit'
import { getDb } from './db/client'
import { getFirebaseAdminAuth } from './firebase-admin'
import { getBearerToken } from './request-auth'
import { consumeRateLimit, pruneRateLimits } from './db/repositories/rate-limits'
import {
  saveChallenge,
  startPartnerSession,
  type PartnerIdentity
} from './db/repositories/referral-accounts'
import { referralName, validReferralId } from './referral-request'

const unavailableInvite = () =>
  error(410, 'この登録用URLは使用済みか有効期限切れです。登録済みの方はログインしてください。')
const digest = (...parts: string[]) =>
  createHmac('sha256', process.env.REFERRAL_AUTH_SECRET!.trim())
    .update(JSON.stringify(parts))
    .digest('hex')
const fingerprint = (data: PartnerIdentity, id: string, code: string) =>
  digest('otp', id, data.email, data.publicName, data.invite, code)
export function partnerIdentity(body: Record<string, unknown>): PartnerIdentity {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (
    email.length > 254 ||
    !/^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(email) ||
    Array.from(email).some((c) => c.charCodeAt(0) < 32)
  )
    throw error(400, 'メールアドレスを確認してください。')
  if (body.invite === undefined) return { email, invite: '', publicName: '' }
  if (typeof body.invite !== 'string' || !/^[a-f0-9]{64}$/.test(body.invite))
    throw error(400, '登録用URLを確認してください。')
  return { email, invite: body.invite, publicName: referralName(body.publicName) }
}
async function limitDelivery(email: string, address: string) {
  const now = new Date(),
    hour = Math.floor(now.getTime() / 3600000),
    expires = new Date((hour + 1) * 3600000)
  const db = getDb()
  await pruneRateLimits(db, now)
  await db.transaction(async (tx) => {
    for (const [scope, value, max] of [
      ['address', address, 15],
      ['mail', email, 5],
      ['all', '', 200]
    ] as const) {
      const key = 'partner:' + digest(scope, String(hour), value)
      if (!(await consumeRateLimit(tx, key, max, expires)))
        throw error(429, '送信回数の上限に達しました。時間をおいてお試しください。')
    }
  })
}
export async function sendPartnerCode(data: PartnerIdentity, address: string) {
  const apiKey = process.env.RESEND_API_KEY?.trim(),
    from = process.env.CONTACT_MAIL_FROM?.trim()
  const failed = () => error(503, '確認コードを送れませんでした。時間をおいて再送してください。')
  if (!apiKey || !from || !address) throw failed()
  await limitDelivery(data.email, address)
  const challengeId = randomUUID(),
    code = String(randomInt(1000000)).padStart(6, '0')
  const saved = await saveChallenge(data, challengeId, fingerprint(data, challengeId, code))
  if (!saved) {
    if (data.invite) throw unavailableInvite()
    // 再訪では、未登録でも同じ形の応答を返す。
    return { challengeId }
  }
  const action = data.invite ? '紹介元登録' : '紹介元マイページへのログイン'
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'koitre-partner/' + challengeId
      },
      body: JSON.stringify({
        from,
        to: [data.email],
        subject: '【Koi-Tre】' + action + 'の確認コード',
        text:
          action +
          'の確認コードは ' +
          code +
          ' です。\n10分以内に元の画面に入力してください。コードは誰にも教えないでください。\n\n次回のログイン https://app.koi-tre.com/partner\nお心当たりのない場合はこのメールを破棄してください。'
      }),
      signal: AbortSignal.timeout(10000)
    })
    if (res.ok && typeof (await res.json())?.id === 'string') return { challengeId }
  } catch {
    /* 宛先・コード・配信事業者の応答をログに含めない。 */
  }
  throw failed()
}
export async function confirmPartnerCode(body: Record<string, unknown>) {
  const data = partnerIdentity(body)
  const { challengeId, code } = body
  if (!validReferralId(challengeId) || typeof code !== 'string' || !/^\d{6}$/.test(code))
    throw error(400, '6桁の確認コードを入力してください。')
  const token = await startPartnerSession(data, {
    method: 'email',
    challengeId,
    codeHash: fingerprint(data, challengeId, code)
  })
  if (!token)
    throw error(
      400,
      '確認コードが正しくないか、期限切れです。最新のコードを確認するか再送してください。'
    )
  return token
}

export async function confirmPartnerGoogle(request: Request, body: Record<string, unknown>) {
  const bearer = getBearerToken(request)
  const invalid = () => error(401, 'Googleでの本人確認ができませんでした。もう一度お試しください。')
  if (!bearer) throw invalid()
  const actor = await getFirebaseAdminAuth()
    .verifyIdToken(bearer, true)
    .catch(() => {
      throw invalid()
    })
  const age = Math.floor(Date.now() / 1000) - actor.auth_time
  if (
    actor.firebase?.sign_in_provider !== 'google.com' ||
    !actor.uid ||
    !actor.email ||
    actor.email_verified !== true ||
    !Number.isInteger(actor.auth_time) ||
    age < -60 ||
    age > 300
  )
    throw invalid()

  // 登録用URLと公開名以外は検証済みのトークンから取得する。
  const data = partnerIdentity({
    email: actor.email,
    invite: body.invite,
    publicName: body.publicName
  })
  const token = await startPartnerSession(data, { method: 'google', uid: actor.uid })
  if (!token) {
    if (data.invite) throw unavailableInvite()
    throw error(
      403,
      'このGoogleアカウントではログインできません。登録時のアカウントかメールアドレスをお使いください。'
    )
  }
  return token
}
