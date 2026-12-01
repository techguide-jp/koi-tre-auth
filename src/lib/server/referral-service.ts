import { createHash, createHmac, randomBytes } from 'node:crypto'
import { error, type RequestEvent } from '@sveltejs/kit'
import { eq, sql } from 'drizzle-orm'
import type { ReferralMetric } from '$lib/referral'
import { getDb } from './db/client'
import { guestPractices, practices, referralEvents } from './db/schema'
import {
  readReferralVisit,
  recordReferralView,
  pruneReferralData,
  type ReferralContext
} from './db/repositories/referrals'
import { referralCollectionAllowed, referralCookie, referralsEnabled } from './referral-request'

type ContextEvent = Pick<RequestEvent, 'cookies' | 'request' | 'url'>
const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex')
const cookieToken = (event: ContextEvent) => {
  const value = event.cookies.get(referralCookie)
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null
}
export async function currentReferral(event: ContextEvent): Promise<ReferralContext | null> {
  if (!referralsEnabled()) return null
  try {
    if (!(await referralCollectionAllowed(event.request))) return null
    const token = cookieToken(event)
    return token ? await readReferralVisit(tokenHash(token)) : null
  } catch {
    console.warn('紹介元を確認できませんでした。練習は紹介元なしで継続します。')
    return null
  }
}
export async function acceptReferral(
  event: ContextEvent & Pick<RequestEvent, 'getClientAddress'>,
  code: string,
  requestId: string
) {
  if (!(await referralCollectionAllowed(event.request))) return { accepted: false }
  const now = new Date(),
    token = randomBytes(32).toString('hex'),
    old = cookieToken(event)
  const secret = process.env.DIFY_UID_SIGNING_SECRET ?? process.env.DIFY_PRACTICE_API_KEY
  if (!secret) throw error(503, '紹介の記録を準備できません。')
  const minute = now.toISOString().slice(0, 16)
  const rateKey = createHmac('sha256', secret)
    .update('referral-rate:' + minute + ':' + event.getClientAddress())
    .digest('hex')
  const result = await recordReferralView(
    { code, requestId, oldHash: old ? tokenHash(old) : null, freshHash: tokenHash(token), rateKey },
    now
  )
  if (result.fresh && result.expiresAt)
    event.cookies.set(referralCookie, token, {
      path: '/',
      httpOnly: true,
      secure: event.url.protocol === 'https:',
      sameSite: 'lax',
      maxAge: Math.max(0, Math.floor((result.expiresAt.getTime() - now.getTime()) / 1000))
    })
  return { accepted: true, partnerId: result.partnerId }
}

// 記録と送信済み印を同じ補助transactionに閉じ、会話保存を巻き戻さない。
// 印は会話と一緒に保持するため、90日後の再送でも集計が増えない。
export async function measureReferralPractice(
  request: Request,
  id: string,
  kind: 'guest' | 'practice'
) {
  if (!referralsEnabled()) return
  try {
    const allowed = await referralCollectionAllowed(request)
    await getDb().transaction(async (tx) => {
      const table = kind === 'guest' ? guestPractices : practices
      const [row] = await tx
        .select({
          id: table.id,
          partnerId: table.referralPartnerId,
          recorded: table.referralRecorded,
          closed: table.referralClosed,
          createdAt: table.createdAt,
          startedAt: kind === 'guest' ? sql<Date | null>`null` : practices.chargedAt,
          completedAt:
            kind === 'guest'
              ? sql<string | Date | null>`${guestPractices.state}->>'completedAt'`
              : practices.completedAt,
          trial:
            kind === 'guest'
              ? sql<string | null>`${guestPractices.state}->>'trial'`
              : sql<string | null>`${practices.adventure}->>'trial'`
        })
        .from(table)
        .where(eq(table.id, id))
        .for('update')
      if (!row?.partnerId || row.closed) return
      if (!allowed) {
        // 途中で計測除外にした会話を、後日の再送でさかのぼって送らない。
        await tx.update(table).set({ referralClosed: true }).where(eq(table.id, id))
        return
      }
      const events: { metric: ReferralMetric; at: Date }[] = []
      if (kind === 'guest') {
        events.push({ metric: 'trial_opened', at: row.createdAt })
        if (row.trial === 'true' && row.completedAt)
          events.push({ metric: 'trial_completed', at: new Date(row.completedAt) })
      } else if (row.trial !== 'true') {
        if (row.startedAt) events.push({ metric: 'practice_started', at: row.startedAt })
        if (row.completedAt)
          events.push({ metric: 'practice_completed', at: new Date(row.completedAt) })
      }
      const recorded = [...row.recorded]
      for (const e of events) {
        if (recorded.includes(e.metric)) continue
        await tx
          .insert(referralEvents)
          .values({
            id: e.metric + ':' + id,
            partnerId: row.partnerId,
            metric: e.metric,
            occurredAt: e.at
          })
          .onConflictDoNothing()
        recorded.push(e.metric)
      }
      await tx.update(table).set({ referralRecorded: recorded }).where(eq(table.id, id))
    })
  } catch {
    console.warn('紹介経由の利用を記録できませんでした。会話の保存結果は維持します。')
  }
}
export async function maintainReferrals() {
  if (!referralsEnabled()) return
  try {
    await pruneReferralData()
  } catch {
    console.warn('紹介データの保持期間整理を完了できませんでした。')
  }
}
