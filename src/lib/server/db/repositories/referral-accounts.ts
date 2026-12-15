import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { error } from '@sveltejs/kit'
import { and, desc, eq, gt, isNotNull, isNull, ne, exists, or } from 'drizzle-orm'
import { referralUrl, type ReferralPortal } from '$lib/referral'
import { getDb } from '../client'
import {
  referralAccounts as accounts,
  referralPartners as partners,
  referralPartnerAudits,
  referralClaims,
  creditGrants
} from '../schema'
import { insertReferral } from './referrals'

export const partnerSessionSeconds = 7 * 86400
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const secretToken = () => randomBytes(32).toString('hex')
const clearCode = { challengeId: null, codeHash: null, codeExpiresAt: null, attempts: 0 }
const unavailable = () => error(401, 'ログインの有効期限が切れたか、紹介の受付が停止中です。')
export async function registrationState(partnerId: string) {
  const [row] = await getDb()
    .select({ verifiedAt: accounts.verifiedAt, expiresAt: accounts.inviteExpiresAt })
    .from(accounts)
    .where(eq(accounts.partnerId, partnerId))
  return { registered: !!row?.verifiedAt, expiresAt: row?.expiresAt?.toISOString() ?? null }
}
export async function issueInvitation(target: { name: string } | { id: string }, actor: string) {
  return getDb().transaction(async (tx) => {
    const partner =
      'id' in target
        ? (await tx.select().from(partners).where(eq(partners.id, target.id)).for('update'))[0]
        : await insertReferral(
            tx,
            { name: target.name, publicName: '登録待ち', message: '', memo: '', status: 'draft' },
            actor
          )
    if (!partner) throw error(404, '紹介元が見つかりません。')
    if (partner.status === 'paused') throw error(409, '停止中の紹介元には発行できません。')
    const token = secretToken()
    const expiresAt = new Date(Date.now() + 7 * 86400000)
    const values = { inviteHash: hash(token), inviteExpiresAt: expiresAt, ...clearCode }
    const [saved] = await tx
      .insert(accounts)
      .values({ partnerId: partner.id, ...values })
      .onConflictDoUpdate({
        target: accounts.partnerId,
        set: values,
        setWhere: isNull(accounts.verifiedAt)
      })
      .returning({ id: accounts.partnerId })
    if (!saved) throw error(409, 'すでに本人登録が完了しています。')
    await tx.insert(referralPartnerAudits).values({
      id: randomUUID(),
      partnerId: partner.id,
      action: 'invited',
      actor,
      revision: partner.revision
    })
    return { partnerId: partner.id, token, expiresAt: expiresAt.toISOString() }
  })
}

export type PartnerIdentity = { email: string; invite: string; publicName: string }
type PartnerProof =
  | { method: 'email'; challengeId: string; codeHash: string }
  | { method: 'google'; uid: string }

function accountMatch(identity: PartnerIdentity, now: Date, googleUid?: string) {
  return identity.invite
    ? and(
        eq(accounts.inviteHash, hash(identity.invite)),
        gt(accounts.inviteExpiresAt, now),
        isNull(accounts.verifiedAt)
      )
    : and(
        isNotNull(accounts.verifiedAt),
        // メールの一致だけでほかの登録をGoogleに紐付けない。
        googleUid
          ? eq(accounts.googleFirebaseUid, googleUid)
          : and(isNull(accounts.googleFirebaseUid), eq(accounts.email, identity.email))
      )
}
export async function saveChallenge(
  identity: PartnerIdentity,
  challengeId: string,
  codeHash: string
) {
  const now = new Date()
  const [row] = await getDb()
    .update(accounts)
    .set({
      challengeId,
      codeHash,
      codeExpiresAt: new Date(now.getTime() + 10 * 60000),
      attempts: 0
    })
    .where(
      and(
        accountMatch(identity, now),
        exists(
          getDb()
            .select({ id: partners.id })
            .from(partners)
            .where(
              and(
                eq(partners.id, accounts.partnerId),
                identity.invite ? ne(partners.status, 'paused') : eq(partners.status, 'active')
              )
            )
        )
      )
    )
    .returning({ id: accounts.partnerId })
  return !!row
}

export async function startPartnerSession(identity: PartnerIdentity, proof: PartnerProof) {
  const googleUid = proof.method === 'google' ? proof.uid : undefined
  const match = () =>
    and(
      accountMatch(identity, new Date(), googleUid),
      proof.method === 'email' ? eq(accounts.challengeId, proof.challengeId) : undefined
    )
  return getDb().transaction(async (tx) => {
    // 停止・再発行と同じ順でロックし、待機中に使われた招待やコードを再検証する。
    const [partner] = await tx
      .select({ id: partners.id, revision: partners.revision })
      .from(partners)
      .innerJoin(accounts, eq(accounts.partnerId, partners.id))
      .where(
        and(
          match(),
          identity.invite ? ne(partners.status, 'paused') : eq(partners.status, 'active')
        )
      )
      .for('update', { of: partners })
    if (!partner) return null
    const [account] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.partnerId, partner.id), match()))
      .for('update')
    if (!account) return null
    if (proof.method === 'email') {
      if (
        !account.codeHash ||
        !account.codeExpiresAt ||
        account.codeExpiresAt.getTime() <= Date.now() ||
        account.attempts >= 5
      )
        return null
      if (
        !timingSafeEqual(Buffer.from(account.codeHash, 'hex'), Buffer.from(proof.codeHash, 'hex'))
      ) {
        // 失敗回数の更新もコミットしてから認証エラーを返す。
        await tx
          .update(accounts)
          .set({ attempts: account.attempts + 1 })
          .where(eq(accounts.partnerId, partner.id))
        return null
      }
    }
    const now = new Date()
    if (identity.invite) {
      const [existing] = await tx
        .select({ id: accounts.partnerId })
        .from(accounts)
        .where(
          or(
            eq(accounts.email, identity.email),
            googleUid ? eq(accounts.googleFirebaseUid, googleUid) : undefined
          )
        )
      if (existing) throw error(409, 'すでに登録されています。登録時の方法でログインしてください。')
      const revision = partner.revision + 1
      await tx
        .update(partners)
        .set({
          status: 'active',
          publicName: identity.publicName,
          revision,
          updatedAt: now,
          updatedBy: 'partner:' + partner.id
        })
        .where(eq(partners.id, partner.id))
      await tx.insert(referralPartnerAudits).values({
        id: randomUUID(),
        partnerId: partner.id,
        action: 'verified',
        actor: 'partner:' + partner.id,
        revision
      })
    }
    const token = secretToken()
    await tx
      .update(accounts)
      .set({
        ...clearCode,
        inviteHash: null,
        inviteExpiresAt: null,
        ...(identity.invite ? { email: identity.email, googleFirebaseUid: googleUid ?? null } : {}),
        verifiedAt: account.verifiedAt ?? now,
        sessionHash: hash(token),
        sessionExpiresAt: new Date(now.getTime() + partnerSessionSeconds * 1000)
      })
      .where(eq(accounts.partnerId, partner.id))
    return token
  })
}
export async function endPartnerSession(token: string) {
  await getDb()
    .update(accounts)
    .set({ sessionHash: null, sessionExpiresAt: null })
    .where(eq(accounts.sessionHash, hash(token)))
}
export async function readPartnerPortal(token: string, page: number): Promise<ReferralPortal> {
  const now = new Date(),
    size = 30
  const [partner] = await getDb()
    .select({
      id: partners.id,
      code: partners.code,
      publicName: partners.publicName,
      google: isNotNull(accounts.googleFirebaseUid)
    })
    .from(accounts)
    .innerJoin(partners, eq(partners.id, accounts.partnerId))
    .where(
      and(
        eq(accounts.sessionHash, hash(token)),
        gt(accounts.sessionExpiresAt, now),
        isNotNull(accounts.verifiedAt),
        eq(partners.status, 'active')
      )
    )
  if (!partner) throw unavailable()
  const rows = await getDb()
    .select({
      nickname: referralClaims.nickname,
      received: referralClaims.claimedAt,
      expires: creditGrants.expiresAt,
      revoked: creditGrants.revokedAt
    })
    .from(referralClaims)
    .innerJoin(creditGrants, eq(referralClaims.grantId, creditGrants.id))
    .where(eq(referralClaims.partnerId, partner.id))
    .orderBy(desc(referralClaims.claimedAt), desc(referralClaims.grantId))
    .limit(size + 1)
    .offset((page - 1) * size)
  return {
    publicName: partner.publicName,
    loginMethod: partner.google ? 'google' : 'email',
    url: referralUrl(partner.code),
    recipients: rows.slice(0, size).map((row) => ({
      nickname: row.nickname,
      receivedOn: row.received.toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' }),
      status: row.revoked || !row.expires || row.expires <= now ? '終了' : '利用期間中'
    })),
    more: rows.length > size
  }
}
