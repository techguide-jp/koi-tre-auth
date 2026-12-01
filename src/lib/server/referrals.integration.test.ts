import { randomUUID, createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import * as schema from './db/schema'
import {
  createReferral,
  updateReferral,
  getPublicReferral,
  readReferralVisit,
  recordReferralView,
  pruneReferralData,
  referralReport,
  listReferrals
} from './db/repositories/referrals'
import { measureReferralPractice, acceptReferral, currentReferral } from './referral-service'
import { POST as createApi, GET as listApi } from '../../routes/api/admin/referrals/+server'
import { GET as detailApi } from '../../routes/api/admin/referrals/[id]/+server'
import { GET as csvApi } from '../../routes/api/admin/referrals/[id]/csv/+server'
import { GET as qrApi } from '../../routes/api/admin/referrals/[id]/qr/+server'
import { POST as viewApi } from '../../routes/api/referrals/visits/+server'
import { POST as practiceApi } from '../../routes/api/me/practices/+server'
import { createGuestPractice } from './db/repositories/guest-practices'
import { submitGuestMessage, claimGuestPractice } from './guest-practice-service'
import { newGuestSession } from './guest-request'
import { generatePracticeReply } from './dify-practice'
import { assessedFeedback } from './fixtures/progression-assessment'
import type { RequestEvent } from '@sveltejs/kit'

let client: PGlite, db: ReturnType<typeof drizzle<typeof schema>>
const uid = 'referral-customer',
  admin = 'referral-admin'
const now = new Date('2026-12-02T05:00:00Z')
const input = {
  name: '相談所の管理名',
  publicName: '架空の結婚相談所',
  message: '会う前のひとことを。',
  memo: '公開してはいけないメモ',
  status: 'draft' as const
}
vi.mock('./db/client', () => ({ getDb: () => db }))
vi.mock('./dify-practice', () => ({ generatePracticeReply: vi.fn() }))
vi.mock('./firebase-admin', () => ({
  getFirebaseAdminAuth: () => ({
    verifyIdToken: async (token: string) => {
      if (token === 'admin') return { uid: admin }
      if (token === 'visitor') return { uid }
      throw Error('invalid fixture')
    }
  })
}))
beforeAll(async () => {
  client = new PGlite()
  db = drizzle(client, { schema })
  const dir = new URL('../../../drizzle/', import.meta.url)
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    for (const statement of (await readFile(new URL(file, dir), 'utf8')).split(
      '--> statement-breakpoint'
    ))
      if (statement.trim()) await client.exec(statement)
  }
})
afterAll(async () => client.close())
beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
  vi.stubEnv('REFERRALS_ENABLED', 'true')
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('KOITRE_ADMIN_UIDS', admin)
  vi.stubEnv('KOITRE_ADMIN_GOOGLE_EMAILS', '')
  vi.stubEnv('DIFY_UID_SIGNING_SECRET', 'local-fixture-secret')
  vi.stubEnv('PRACTICE_ENABLED', 'true')
  vi.stubEnv('DIFY_PRACTICE_API_KEY', 'fixture-key')
  vi.stubEnv('BILLING_ENABLED', 'false')
  await client.exec('TRUNCATE users, referral_partners, guest_sessions, guest_rate_limits CASCADE')
  await db.insert(schema.users).values([{ firebaseUid: uid }, { firebaseUid: admin }])
  vi.mocked(generatePracticeReply).mockImplementation(async (input) => ({
    reply: 'お話しできてうれしいです。',
    feedback: assessedFeedback(input.text),
    presentation: { emotion: 'smile', gesture: '笑う' },
    mission: null
  }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})
function event(
  path: string,
  options: {
    method?: string
    token?: string
    body?: unknown
    measure?: boolean
    jar?: Map<string, string>
  } = {}
) {
  const jar = options.jar ?? new Map<string, string>()
  return {
    request: new Request('https://app.koi-tre.com' + path, {
      method: options.method ?? 'GET',
      headers: {
        origin: 'https://app.koi-tre.com',
        ...(options.token ? { authorization: 'Bearer ' + options.token } : {}),
        ...(options.measure ? { 'x-koi-measurement': 'external' } : {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {})
    }),
    url: new URL('https://app.koi-tre.com' + path),
    params: { id: path.split('/')[4] ?? '' },
    cookies: {
      get: (name: string) => jar.get(name),
      set: (name: string, value: string) => jar.set(name, value)
    },
    getClientAddress: () => '192.0.2.31'
  } as unknown as RequestEvent
}
async function partner() {
  const p = await createReferral(input, admin)
  return updateReferral(p.id, { ...input, status: 'active' }, p.revision, admin)
}
async function visit(p: Awaited<ReturnType<typeof partner>>, jar = new Map<string, string>()) {
  const e = event('/api/referrals/visits', { method: 'POST', measure: true, jar })
  await acceptReferral(e, p.code, randomUUID())
  return { e, jar, context: (await currentReferral(e))! }
}

describe('紹介元の公開と権限', () => {
  it('管理名・公開名の名前検索をどちらも公開状態で絞り込む', async () => {
    const matching = '合同紹介先'
    async function create(name: string, publicName: string, status: 'active' | 'paused' | 'draft') {
      const draft = await createReferral({ ...input, name, publicName }, admin)
      return updateReferral(draft.id, { ...input, name, publicName, status }, draft.revision, admin)
    }
    const activeName = await create(matching, '公開名A', 'active')
    const activePublic = await create('管理名B', matching, 'active')
    const paused = await create(matching, '公開名C', 'paused')
    await create(matching, '公開名D', 'draft')
    expect((await listReferrals(7, matching, 'active')).partners.map((p) => p.id).sort()).toEqual(
      [activeName.id, activePublic.id].sort()
    )
    expect((await listReferrals(7, matching, 'paused')).partners.map((p) => p.id)).toEqual([
      paused.id
    ])
    expect((await listReferrals(7, matching, 'all')).partners).toHaveLength(4)
  })

  it('登録は下書きから始まり、公開情報にはメモも管理名も含めない', async () => {
    const p = await createReferral({ ...input, status: 'active' }, admin)
    expect(p.status).toBe('draft')
    expect(p.code).toMatch(/^[a-f0-9]{24}$/)
    expect(await getPublicReferral(p.code)).toBeNull()
    const a = await updateReferral(p.id, { ...input, status: 'active' }, p.revision, admin)
    expect(a.code).toBe(p.code)
    const publicView = await getPublicReferral(p.code)
    expect(publicView).toEqual({
      id: p.id,
      code: p.code,
      publicName: input.publicName,
      message: input.message
    })
    await expect(
      updateReferral(p.id, { ...input, status: 'paused' }, p.revision, admin)
    ).rejects.toMatchObject({ status: 409 })
    await updateReferral(p.id, { ...input, status: 'paused' }, a.revision, admin)
    expect(await getPublicReferral(p.code)).toBeNull()
    expect(await db.select().from(schema.referralPartnerAudits)).toHaveLength(3)
  })
  it('すべての管理APIで認証と運営権限が必要', async () => {
    const p = await partner()
    for (const api of [listApi, detailApi, csvApi, qrApi]) {
      const e = event('/api/admin/referrals/' + p.id)
      await expect(api(e as never)).rejects.toMatchObject({ status: 401 })
      const ordinary = event('/api/admin/referrals/' + p.id, { token: 'visitor' })
      await expect(api(ordinary as never)).rejects.toMatchObject({ status: 403 })
    }
  })
  it('管理者が登録・一覧・CSV・QRを取得でき、悪意ある入力を保存しない', async () => {
    await expect(
      createApi(
        event('/api/admin/referrals', {
          method: 'POST',
          token: 'admin',
          body: { ...input, name: '<script>x</script>' }
        }) as never
      )
    ).rejects.toMatchObject({ status: 400 })
    const created = await createApi(
      event('/api/admin/referrals', {
        method: 'POST',
        token: 'admin',
        body: { ...input, name: '=HYPERLINK("https://example.test")' }
      }) as never
    )
    const p = await created.json()
    expect(p.status).toBe('draft')
    const list = await listApi(event('/api/admin/referrals', { token: 'admin' }) as never)
    expect((await list.json()).partners).toHaveLength(1)
    const e = event('/api/admin/referrals/' + p.id, { token: 'admin' })
    const csv = await csvApi(e as never)
    expect(csv.headers.get('cache-control')).toBe('no-store')
    const csvText = await csv.text()
    expect(csvText).not.toContain(input.memo)
    expect(csvText).toContain(`"'=HYPERLINK(""https://example.test"")"`)
    const qr = await qrApi(e as never)
    expect(qr.headers.get('content-type')).toBe('image/png')
    expect(Array.from(new Uint8Array(await qr.arrayBuffer()).slice(0, 8))).toEqual([
      137, 80, 78, 71, 13, 10, 26, 10
    ])
  })
})
describe('紹介リンクの受付と保持', () => {
  it('再表示・再送・別紹介元・無効化・期限切れを区別する', async () => {
    const a = await partner(),
      { e, jar, context } = await visit(a)
    expect(context.referralPartnerId).toBe(a.id)
    const hash = context.referralVisitId,
      before = await db.query.referralVisits.findFirst()
    await acceptReferral(e, a.code, randomUUID())
    const requestId = randomUUID()
    await acceptReferral(e, a.code, requestId)
    await acceptReferral(e, a.code, requestId)
    expect(await db.select().from(schema.referralVisits)).toHaveLength(1)
    expect((await db.query.referralVisits.findFirst())?.expiresAt).toEqual(before?.expiresAt)
    const report = (await referralReport(7, a.id, new Date(now.getTime() + 1))).report
    expect(report.totals.visit).toBe(1)
    expect(report.totals.page_view).toBe(3)
    const b = await partner()
    await acceptReferral(e, b.code, randomUUID())
    expect((await currentReferral(e))?.referralPartnerId).toBe(b.id)
    await expect(acceptReferral(e, '0'.repeat(24), randomUUID())).rejects.toMatchObject({
      status: 404
    })
    expect((await currentReferral(e))?.referralPartnerId).toBe(b.id)
    await updateReferral(b.id, { ...input, status: 'paused' }, b.revision, admin)
    expect(await currentReferral(e)).toBeNull()
    expect(await readReferralVisit(hash, new Date(now.getTime() + 31 * 86400000))).toBeNull()
    expect(jar.has('koi_referral')).toBe(true)
  })
  it('Origin、運営者、除外・Preview・機能停止で記録されない', async () => {
    const p = await partner(),
      body = { code: p.code, requestId: randomUUID() }
    const bad = event('/api/referrals/visits', { method: 'POST', measure: true, body })
    bad.request.headers.set('origin', 'https://outside.invalid')
    await expect(viewApi(bad as never)).rejects.toMatchObject({ status: 403 })
    for (const e of [
      event('/api/referrals/visits', { method: 'POST', body }),
      event('/api/referrals/visits', { method: 'POST', body, token: 'admin', measure: true })
    ])
      expect(await (await viewApi(e as never)).json()).toEqual({ accepted: false })
    vi.stubEnv('VERCEL_ENV', 'preview')
    expect(
      await acceptReferral(event('/api/referrals/visits', { measure: true }), p.code, randomUUID())
    ).toEqual({ accepted: false })
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('REFERRALS_ENABLED', 'false')
    expect(await currentReferral(event('/'))).toBeNull()
    expect(await db.select().from(schema.referralEvents)).toHaveLength(0)
  })
  it('同じ短時間枠の受付上限を超えると訪問を追加しない', async () => {
    const p = await partner(),
      oldHash = null
    for (let i = 0; i < 60; i++)
      await recordReferralView(
        {
          code: p.code,
          requestId: randomUUID(),
          oldHash,
          freshHash: createHash('sha256').update(String(i)).digest('hex'),
          rateKey: 'same-minute'
        },
        now
      )
    await expect(
      recordReferralView(
        {
          code: p.code,
          requestId: randomUUID(),
          oldHash,
          freshHash: 'x'.repeat(64),
          rateKey: 'same-minute'
        },
        now
      )
    ).rejects.toMatchObject({ status: 429 })
    expect(await db.select().from(schema.referralVisits)).toHaveLength(60)
  })
})
describe('会話の紹介紐付けと成果', () => {
  it('体験の完了・ログイン後保存・再送で通常練習へ二重計上しない', async () => {
    const p = await partner(),
      { e, context } = await visit(p)
    const session = newGuestSession(now),
      id = randomUUID()
    await createGuestPractice(
      session,
      id,
      { version: 1, characterId: 'aoi', episodeId: 'aoi-1', turns: 3 },
      { day: 'fixture', hash: 'fixture' },
      now,
      context
    )
    await measureReferralPractice(e.request, id, 'guest')
    expect(
      (await referralReport(7, p.id, new Date(now.getTime() + 1))).report.totals.trial_opened
    ).toBe(1)
    await submitGuestMessage(
      {
        sessionId: session.id,
        id,
        requestId: randomUUID(),
        expectedTurn: 0,
        text: '今日はお会いできてうれしいです。'
      },
      { day: 'fixture', hash: 'fixture' }
    )
    await measureReferralPractice(e.request, id, 'guest')
    await measureReferralPractice(e.request, id, 'guest')
    await claimGuestPractice(session.id, id, uid)
    const saved = await db.query.practices.findFirst({ where: eq(schema.practices.id, id) })
    expect(saved?.referralPartnerId).toBe(p.id)
    await measureReferralPractice(e.request, id, 'practice')
    const report = (await referralReport(7, p.id, new Date(now.getTime() + 1))).report
    expect(report.totals.trial_completed).toBe(1)
    expect(report.totals.practice_completed).toBe(0)
    expect(report.totals.practice_started).toBe(0)
    await pruneReferralData(new Date(now.getTime() + 121 * 86400000))
    await measureReferralPractice(e.request, id, 'practice')
    expect(await db.select().from(schema.referralEvents)).toHaveLength(0)
    expect(await db.select().from(schema.referralDailyCounts)).toHaveLength(4)
  })
  it('新規通常練習だけに確定し、後から別の紹介元で上書きしない', async () => {
    const p = await partner(),
      { jar } = await visit(p),
      id = randomUUID(),
      body = { id, sceneId: 'cafe' }
    const e = event('/api/me/practices', {
      method: 'POST',
      token: 'visitor',
      measure: true,
      jar,
      body
    })
    await practiceApi(e as never)
    const another = await partner()
    await visit(another, jar)
    await practiceApi(
      event('/api/me/practices', {
        method: 'POST',
        token: 'visitor',
        measure: true,
        jar,
        body
      }) as never
    )
    const row = await db.query.practices.findFirst({ where: eq(schema.practices.id, id) })
    expect(row?.referralPartnerId).toBe(p.id)
    await measureReferralPractice(e.request, id, 'practice')
    expect(
      (await referralReport(7, p.id, new Date(now.getTime() + 1))).report.totals.practice_started
    ).toBe(0)
    await db
      .update(schema.practices)
      .set({ chargedAt: now, completedAt: now })
      .where(eq(schema.practices.id, id))
    await updateReferral(p.id, { ...input, status: 'paused' }, p.revision, admin)
    await measureReferralPractice(e.request, id, 'practice')
    await measureReferralPractice(e.request, id, 'practice')
    expect(
      (await referralReport(7, p.id, new Date(now.getTime() + 1))).report.totals.practice_completed
    ).toBe(1)
    await pruneReferralData(new Date(now.getTime() + 121 * 86400000))
    await measureReferralPractice(e.request, id, 'practice')
    expect(await db.select().from(schema.referralEvents)).toHaveLength(0)
  })
  it('途中で計測停止にした会話を後から補完しない', async () => {
    const p = await partner(),
      { e, context } = await visit(p),
      id = randomUUID()
    await db
      .insert(schema.practices)
      .values({ id, uid, sceneId: 'cafe', ...context, chargedAt: now })
    await measureReferralPractice(event('/').request, id, 'practice')
    await measureReferralPractice(e.request, id, 'practice')
    expect(
      (await referralReport(7, p.id, new Date(now.getTime() + 1))).report.totals.practice_started
    ).toBe(0)
  })
  it('JSTの境界と、開始と完了の異なる期間をそれぞれ集計する', async () => {
    const p = await partner()
    await db.insert(schema.referralEvents).values([
      {
        id: 'before',
        partnerId: p.id,
        metric: 'practice_started',
        occurredAt: new Date('2026-11-25T14:59:59Z')
      },
      {
        id: 'inside',
        partnerId: p.id,
        metric: 'practice_completed',
        occurredAt: new Date('2026-11-25T15:00:00Z')
      }
    ])
    const report = (await referralReport(7, p.id, now)).report
    expect(report.totals.practice_started).toBe(0)
    expect(report.totals.practice_completed).toBe(1)
    expect(report.daily[0].date).toBe('2026-11-26')
  })
})
