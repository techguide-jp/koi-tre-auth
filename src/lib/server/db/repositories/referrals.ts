import { randomBytes, randomUUID } from 'node:crypto'
import { and, eq, gt, gte, lt, desc, sql, inArray, type SQL } from 'drizzle-orm'
import { error } from '@sveltejs/kit'
import {
  emptyReferralCounts,
  type ReferralInput,
  type ReferralMetric,
  type ReferralPartner,
  type ReferralReport
} from '$lib/referral'
import { adminPeriod } from '$lib/server/admin-operations-request'
import { getDb, type Database } from '../client'
import {
  referralPartners,
  referralAccounts,
  referralPartnerAudits,
  referralVisits,
  referralEvents,
  referralDailyCounts
} from '../schema'
import { consumeRateLimit, pruneRateLimits } from './rate-limits'

export type ReferralContext = { referralPartnerId: string; referralVisitId: string }
const partnerView = (row: typeof referralPartners.$inferSelect): ReferralPartner => ({
  id: row.id,
  code: row.code,
  name: row.name,
  publicName: row.publicName,
  message: row.message,
  memo: row.memo,
  status: row.status,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString()
})
export async function createReferral(input: ReferralInput, actor: string) {
  return getDb().transaction((tx) => insertReferral(tx, input, actor))
}
export async function insertReferral(
  tx: Pick<Database, 'insert'>,
  input: ReferralInput,
  actor: string
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const [row] = await tx
      .insert(referralPartners)
      .values({
        ...input,
        status: 'draft',
        id: randomUUID(),
        code: randomBytes(12).toString('hex'),
        createdBy: actor,
        updatedBy: actor
      })
      .onConflictDoNothing()
      .returning()
    if (!row) continue
    await tx.insert(referralPartnerAudits).values({
      id: randomUUID(),
      partnerId: row.id,
      action: 'created',
      actor,
      revision: row.revision
    })
    return partnerView(row)
  }
  throw error(503, '紹介コードを発行できませんでした。もう一度お試しください。')
}
export async function updateReferral(
  id: string,
  input: ReferralInput,
  revision: number,
  actor: string
) {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(referralPartners)
      .set({ ...input, revision: revision + 1, updatedBy: actor, updatedAt: new Date() })
      .where(and(eq(referralPartners.id, id), eq(referralPartners.revision, revision)))
      .returning()
    if (!row) throw error(409, '別の操作で更新されています。再読み込みしてから保存してください。')
    await tx.insert(referralPartnerAudits).values({
      id: randomUUID(),
      partnerId: id,
      action: input.status,
      actor,
      revision: row.revision
    })
    if (row.status === 'paused') {
      // 再公開しても停止前の招待・未使用コード・ログインを復活させない。
      await tx
        .update(referralAccounts)
        .set({
          inviteHash: null,
          inviteExpiresAt: null,
          challengeId: null,
          codeHash: null,
          codeExpiresAt: null,
          sessionHash: null,
          sessionExpiresAt: null
        })
        .where(eq(referralAccounts.partnerId, id))
    }
    return partnerView(row)
  })
}
export async function getReferral(id: string) {
  const row = await getDb().query.referralPartners.findFirst({ where: eq(referralPartners.id, id) })
  if (!row) throw error(404, '紹介元が見つかりません。')
  return partnerView(row)
}
export async function getPublicReferral(code: string) {
  const [row] = await getDb()
    .select({
      id: referralPartners.id,
      code: referralPartners.code,
      publicName: referralPartners.publicName,
      message: referralPartners.message
    })
    .from(referralPartners)
    .where(and(eq(referralPartners.code, code), eq(referralPartners.status, 'active')))
  return row ?? null
}
export async function readReferralVisit(
  hash: string,
  now = new Date()
): Promise<ReferralContext | null> {
  const [row] = await getDb()
    .select({ referralPartnerId: referralVisits.partnerId, referralVisitId: referralVisits.id })
    .from(referralVisits)
    .innerJoin(referralPartners, eq(referralVisits.partnerId, referralPartners.id))
    .where(
      and(
        eq(referralVisits.id, hash),
        gt(referralVisits.expiresAt, now),
        eq(referralPartners.status, 'active')
      )
    )
  return row ?? null
}
export async function recordReferralView(
  input: {
    code: string
    requestId: string
    oldHash: string | null
    freshHash: string
    rateKey: string
  },
  now = new Date()
) {
  return getDb().transaction(async (tx) => {
    const [partner] = await tx
      .select()
      .from(referralPartners)
      .where(and(eq(referralPartners.code, input.code), eq(referralPartners.status, 'active')))
      .for('share')
    if (!partner) throw error(404, '現在この紹介リンクは利用できません。')
    const id = 'page_view:' + input.requestId
    const prior = await tx.query.referralEvents.findFirst({ where: eq(referralEvents.id, id) })
    if (prior) {
      if (prior.partnerId !== partner.id) throw error(409, '別の表示として開き直してください。')
      return { partnerId: partner.id, fresh: false, expiresAt: null }
    }
    if (
      !(await consumeRateLimit(
        tx,
        'referral:' + input.rateKey,
        60,
        new Date(now.getTime() + 2 * 3600000)
      ))
    )
      throw error(429, '少し時間をおいてからお試しください。')
    const current = input.oldHash
      ? await tx.query.referralVisits.findFirst({
          where: and(
            eq(referralVisits.id, input.oldHash),
            gt(referralVisits.expiresAt, now),
            eq(referralVisits.partnerId, partner.id)
          )
        })
      : null
    const hash = current?.id ?? input.freshHash
    const expiresAt = current?.expiresAt ?? new Date(now.getTime() + 30 * 86400000)
    // 表示IDの競合で片方が再送になった場合、紹介記録も一緒にロールバックする。
    const [view] = await tx
      .insert(referralEvents)
      .values({ id, partnerId: partner.id, metric: 'page_view', occurredAt: now })
      .onConflictDoNothing()
      .returning()
    if (!view) return { partnerId: partner.id, fresh: false, expiresAt: null }
    if (!current) {
      await tx
        .insert(referralVisits)
        .values({ id: hash, partnerId: partner.id, createdAt: now, expiresAt })
      await tx
        .insert(referralEvents)
        .values({ id: 'visit:' + hash, partnerId: partner.id, metric: 'visit', occurredAt: now })
        .onConflictDoNothing()
    }
    return { partnerId: partner.id, fresh: !current, expiresAt }
  })
}
export async function referralReport(days: 7 | 30, partnerId?: string, now = new Date()) {
  const period = adminPeriod(days, now)
  const start = new Date(period.from)
  const filter = and(
    gte(referralEvents.occurredAt, start),
    lt(referralEvents.occurredAt, now),
    partnerId ? eq(referralEvents.partnerId, partnerId) : undefined
  )
  const day = sql<string>`to_char(${referralEvents.occurredAt} at time zone 'Asia/Tokyo', 'YYYY-MM-DD')`
  const rows = await getDb()
    .select({
      partnerId: referralEvents.partnerId,
      day,
      metric: referralEvents.metric,
      count: sql<number>`count(*)::int`
    })
    .from(referralEvents)
    .where(filter)
    .groupBy(referralEvents.partnerId, day, referralEvents.metric)
  const report: ReferralReport = {
    days,
    from: period.from,
    until: period.to,
    generatedAt: now.toISOString(),
    totals: emptyReferralCounts(),
    daily: period.dates.map((date) => ({ date, counts: emptyReferralCounts() }))
  }
  const byPartner = new Map<string, ReturnType<typeof emptyReferralCounts>>()
  for (const row of rows) {
    report.totals[row.metric] += row.count
    report.daily.find((d) => d.date === row.day)!.counts[row.metric] += row.count
    const counts = byPartner.get(row.partnerId) ?? emptyReferralCounts()
    counts[row.metric] += row.count
    byPartner.set(row.partnerId, counts)
  }
  return { report, byPartner }
}
export async function listReferrals(days: 7 | 30, query: string, status: string) {
  const conditions: SQL[] = []
  if (query)
    conditions.push(
      sql`(position(${query} in ${referralPartners.name}) > 0 or position(${query} in ${referralPartners.publicName}) > 0)`
    )
  if (status !== 'all')
    conditions.push(eq(referralPartners.status, status as ReferralInput['status']))
  const rows = await getDb()
    .select()
    .from(referralPartners)
    .where(and(...conditions))
    .orderBy(desc(referralPartners.updatedAt))
    .limit(201)
  const { report, byPartner } = await referralReport(days)
  return {
    partners: rows.slice(0, 200).map((row) => ({
      ...partnerView(row),
      counts: byPartner.get(row.id) ?? emptyReferralCounts()
    })),
    report,
    truncated: rows.length > 200
  }
}

export async function pruneReferralData(now = new Date()) {
  const db = getDb(),
    cutoff = new Date(now.getTime() - 90 * 86400000)
  await db.transaction(async (tx) => {
    // DELETE RETURNINGの実削除分だけ加算するので、並行する整理でも日次件数は増殖しない。
    const removed = await tx
      .delete(referralEvents)
      .where(
        inArray(
          referralEvents.id,
          tx
            .select({ id: referralEvents.id })
            .from(referralEvents)
            .where(lt(referralEvents.occurredAt, cutoff))
            .orderBy(referralEvents.occurredAt, referralEvents.id)
            .limit(200)
            .for('update', { skipLocked: true })
        )
      )
      .returning()
    const totals = new Map<
      string,
      { partnerId: string; day: string; metric: ReferralMetric; count: number }
    >()
    for (const e of removed) {
      const day = new Date(e.occurredAt.getTime() + 9 * 3600000).toISOString().slice(0, 10),
        key = e.partnerId + day + e.metric
      const row = totals.get(key) ?? { partnerId: e.partnerId, day, metric: e.metric, count: 0 }
      row.count++
      totals.set(key, row)
    }
    const counts = [...totals.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, value]) => value)
    if (counts.length)
      await tx
        .insert(referralDailyCounts)
        .values(counts)
        .onConflictDoUpdate({
          target: [
            referralDailyCounts.partnerId,
            referralDailyCounts.day,
            referralDailyCounts.metric
          ],
          set: { count: sql`${referralDailyCounts.count} + excluded.count` }
        })
    await tx
      .delete(referralVisits)
      .where(
        inArray(
          referralVisits.id,
          tx
            .select({ id: referralVisits.id })
            .from(referralVisits)
            .where(lt(referralVisits.expiresAt, cutoff))
            .orderBy(referralVisits.expiresAt, referralVisits.id)
            .limit(100)
            .for('update', { skipLocked: true })
        )
      )
  })
  await pruneRateLimits(db, now)
}
