import { randomUUID } from 'node:crypto'
import { and, eq, gt, isNotNull, isNull, notInArray, or, lte, sql } from 'drizzle-orm'
import { error } from '@sveltejs/kit'
import { PLUS_CREDITS, referralGrantPrefix } from '$lib/billing'
import { getDb } from '../client'
import type { CreditDb } from './credits'
import {
  billingCheckouts,
  billingSubscriptions,
  creditGrants,
  referralAccounts,
  referralClaims,
  referralPartners,
  users
} from '../schema'

// 同じ日本時間の時刻を維持し、1月31日などは翌月末に揃える。
export function nextReferralMonth(now: Date) {
  const offset = 9 * 3600000
  const local = new Date(now.getTime() + offset)
  const lastDay = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 2, 0)
  ).getUTCDate()
  local.setUTCMonth(local.getUTCMonth() + 1, Math.min(local.getUTCDate(), lastDay))
  return new Date(local.getTime() - offset)
}

// LPの事前確認と、会員行をロックした付与時の再確認で同じ対象条件を使う。
export async function referralClaimStatus(db: CreditDb, uid: string, now = new Date()) {
  const [previous] = await db
    .select({
      partnerId: referralClaims.partnerId,
      expiresAt: creditGrants.expiresAt,
      revokedAt: creditGrants.revokedAt
    })
    .from(referralClaims)
    .innerJoin(creditGrants, eq(creditGrants.id, referralClaims.grantId))
    .where(eq(referralClaims.uid, uid))
  if (previous)
    return {
      partnerId: previous.partnerId,
      expiresAt: (previous.revokedAt ?? previous.expiresAt)?.toISOString() ?? null,
      blocked: ''
    }
  const [subscription] = await db
    .select({ id: billingSubscriptions.id })
    .from(billingSubscriptions)
    .where(
      and(
        eq(billingSubscriptions.uid, uid),
        gt(billingSubscriptions.periodEnd, now),
        notInArray(billingSubscriptions.status, ['canceled', 'incomplete_expired'])
      )
    )
    .limit(1)
  const [active] = await db
    .select({ id: creditGrants.id })
    .from(creditGrants)
    .where(
      and(
        eq(creditGrants.uid, uid),
        eq(creditGrants.kind, 'plus'),
        isNull(creditGrants.revokedAt),
        lte(creditGrants.startsAt, now),
        or(isNull(creditGrants.expiresAt), gt(creditGrants.expiresAt, now))
      )
    )
    .limit(1)
  if (subscription || active) return { blocked: 'Plusのご利用中は紹介特典を受け取れません。' }
  // Stripe側でまだ有効な購入URLがある場合は、応答を失った注文も含めて重複を防ぐ。
  const [pending] = await db
    .select({ id: billingCheckouts.id })
    .from(billingCheckouts)
    .where(
      and(
        eq(billingCheckouts.uid, uid),
        eq(billingCheckouts.product, 'plus'),
        notInArray(billingCheckouts.status, ['completed', 'expired']),
        or(
          gt(billingCheckouts.expiresAt, now),
          sql`(${billingCheckouts.requestParams}->>'expires_at')::bigint > ${Math.floor(now.getTime() / 1000)}`
        )
      )
    )
    .limit(1)
  if (pending)
    return { blocked: 'Plusの購入手続き中です。購入画面の期限が切れてからお試しください。' }
  return { blocked: '' }
}

export async function claimReferralPlus(
  uid: string,
  code: string,
  publicName: string,
  nickname: string
) {
  return getDb().transaction(async (tx) => {
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.firebaseUid, uid))
      .for('update')
    if (!user) throw error(409, 'ログインし直してからお試しください。')
    const [partner] = await tx
      .select({ id: referralPartners.id, publicName: referralPartners.publicName })
      .from(referralPartners)
      .innerJoin(referralAccounts, eq(referralAccounts.partnerId, referralPartners.id))
      .where(
        and(
          eq(referralPartners.code, code),
          eq(referralPartners.status, 'active'),
          isNotNull(referralAccounts.verifiedAt)
        )
      )
      .for('share', { of: referralPartners })
    if (!partner) throw error(404, 'この紹介リンクでは現在特典を受け取れません。')
    if (partner.publicName !== publicName)
      throw error(409, '紹介元の表示名が変更されました。ページを再読み込みしてください。')
    const now = new Date()
    const status = await referralClaimStatus(tx, uid, now)
    if (status.partnerId) {
      if (status.partnerId !== partner.id)
        throw error(409, '別の紹介で特典を受け取っています。紹介特典は1アカウント1回です。')
      return { expiresAt: status.expiresAt, alreadyClaimed: true }
    }
    if (status.blocked) throw error(409, status.blocked)
    const grantId = referralGrantPrefix + randomUUID(),
      expiresAt = nextReferralMonth(now)
    await tx
      .insert(creditGrants)
      .values({ id: grantId, uid, kind: 'plus', units: PLUS_CREDITS, startsAt: now, expiresAt })
    await tx.insert(referralClaims).values({
      uid,
      partnerId: partner.id,
      nickname,
      grantId,
      claimedAt: now,
      partnerPublicName: publicName
    })
    return { expiresAt: expiresAt.toISOString(), alreadyClaimed: false }
  })
}
