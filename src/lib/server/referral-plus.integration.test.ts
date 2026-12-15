import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import * as schema from './db/schema'
import { hasPaidPracticeAccess, PLUS_CREDITS } from '$lib/billing'
import { referralUrl, type ReferralInvitation } from '$lib/referral'
import { referralInput } from './referral-request'
import { getReferral, updateReferral, createReferral } from './db/repositories/referrals'
import { getBillingOverview } from './db/repositories/credits'
import { nextReferralMonth } from './db/repositories/referral-claims'
import { createPractice, reservePracticeTurn } from './db/repositories/practices'
import { POST as issue } from '../../routes/api/admin/referrals/invitations/+server'
import {
  GET as portal,
  POST as send,
  PUT as confirm,
  DELETE as logout
} from '../../routes/api/referrals/partner/+server'
import { GET as eligibility, POST as claim } from '../../routes/api/me/referral-claim/+server'
import { load as landing } from '../../routes/r/[code]/+page.server'

let client: PGlite, db: ReturnType<typeof drizzle<typeof schema>>
const uid = 'free',
  admin = 'operator',
  email = 'partner@example.test',
  publicName = '架空相談所'
const now = new Date('2026-01-30T16:20:00Z')
const origin = 'https://app.koi-tre.com'
vi.mock('./db/client', () => ({ getDb: () => db }))
const verifyIdToken = vi.fn<
  (uid: string, checkRevoked?: boolean) => Promise<Record<string, unknown>>
>(async (uid) => ({ uid }))
vi.mock('./firebase-admin', () => ({
  getFirebaseAdminAuth: () => ({ verifyIdToken })
}))
const delivery = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
  Response.json({ id: 'fixture' })
)
beforeAll(async () => {
  client = new PGlite()
  db = drizzle(client, { schema })
  const dir = new URL('../../../drizzle/', import.meta.url)
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    await client.exec(await readFile(new URL(file, dir), 'utf8'))
  }
})
afterAll(async () => client.close())
beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
  vi.stubEnv('KOITRE_ADMIN_UIDS', admin)
  vi.stubEnv('REFERRALS_ENABLED', 'true')
  vi.stubEnv('REFERRAL_AUTH_SECRET', 'test-secret-for-referral-codes-only')
  vi.stubEnv('RESEND_API_KEY', 'fixture')
  vi.stubEnv('CONTACT_MAIL_FROM', 'from@example.test')
  vi.stubGlobal('fetch', delivery)
  await client.exec('TRUNCATE users,referral_partners,guest_rate_limits CASCADE')
  await db
    .insert(schema.users)
    .values([
      { firebaseUid: uid, email: 'private@example.test', displayName: '本人の名前' },
      { firebaseUid: admin },
      { firebaseUid: 'other' }
    ])
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
type Jar = Map<string, string>
type TestRequest = Parameters<typeof issue>[0] &
  Parameters<typeof claim>[0] &
  Parameters<typeof portal>[0]
function event(
  body: unknown = {},
  user = '',
  jar: Jar = new Map(),
  query = '',
  from = origin
): TestRequest {
  return {
    url: new URL(origin + '/api/referrals/partner' + query),
    request: new Request(origin, {
      method: 'POST',
      headers: { origin: from, authorization: 'Bearer ' + user },
      body: JSON.stringify(body)
    }),
    cookies: {
      get: (k: string) => jar.get(k),
      set: (k: string, v: string) => jar.set(k, v),
      delete: (k: string) => jar.delete(k)
    },
    getClientAddress: () => '192.0.2.2'
  } as unknown as TestRequest
}
async function invite(id?: string) {
  const response = await issue(event(id ? { id } : { name: '運営用の管理名' }, admin))
  expect(response.headers.get('cache-control')).toBe('no-store')
  const invitation: ReferralInvitation = await response.json()
  const url = new URL(invitation.url)
  expect(url.pathname).toBe('/partner/register')
  expect(url.search).toBe('')
  return { id: invitation.partnerId, invite: url.hash.slice(1) }
}
async function requestCode(data: { email: string; invite?: string; publicName?: string }) {
  const result = await (await send(event(data))).json()
  const mail = JSON.parse(String(delivery.mock.calls.at(-1)![1].body))
  expect(mail.to).toEqual([data.email])
  const code = mail.text.match(/\b\d{6}\b/)![0]
  expect(Object.keys(result)).toEqual(['challengeId'])
  return { ...data, challengeId: result.challengeId, code }
}
async function register(address = email, id?: string) {
  const link = await invite(id),
    jar = new Map<string, string>()
  const payload = await requestCode({ invite: link.invite, email: address, publicName })
  await confirm(event(payload, '', jar))
  const partner = await getReferral(link.id)
  const body = { code: partner.code, publicName, nickname: 'ココ' }
  return { jar, partner, body, payload }
}
const load = (code: string) => landing({ params: { code }, setHeaders: vi.fn() } as never)
it('管理者の仮発行に限定し、公開コードや別オリジンで登録できない', async () => {
  await expect(issue(event({}))).rejects.toMatchObject({ status: 401 })
  await expect(issue(event({ name: 'abc' }, uid))).rejects.toMatchObject({ status: 403 })
  await expect(
    issue(event({}, admin, new Map(), '', 'https://example.test'))
  ).rejects.toMatchObject({ status: 403 })
  const link = await invite(),
    draft = await getReferral(link.id)
  await expect(load(draft.code)).rejects.toMatchObject({ status: 404 })
  await expect(send(event({ email, publicName, invite: draft.code }))).rejects.toMatchObject({
    status: 400
  })
  await expect(send(event({ email, publicName, invite: 'a'.repeat(64) }))).rejects.toMatchObject({
    status: 410
  })
  expect(delivery).not.toHaveBeenCalled()
})
it('再発行・期限切れ・再送で古いURLとコードを無効にし、誤入力と改変を拒否する', async () => {
  const link = await invite()
  const first = await requestCode({ email, publicName, invite: link.invite })
  const replacement = await invite(link.id)
  await expect(send(event(first))).rejects.toMatchObject({ status: 410 })
  await expect(confirm(event(first))).rejects.toMatchObject({ status: 400 })
  const input = { email, publicName, invite: replacement.invite }
  const second = await requestCode(input)
  const latest = await requestCode(input)
  await expect(confirm(event(second))).rejects.toMatchObject({ status: 400 })
  await expect(confirm(event({ ...latest, publicName: '別名' }))).rejects.toMatchObject({
    status: 400
  })
  for (let i = 0; i < 5; i++)
    await expect(
      confirm(event({ ...latest, code: latest.code === '000000' ? '111111' : '000000' }))
    ).rejects.toMatchObject({ status: 400 })
  await expect(confirm(event(latest))).rejects.toMatchObject({ status: 400 })
  const expired = await requestCode(input)
  vi.setSystemTime(now.getTime() + 10 * 60000)
  await expect(confirm(event(expired))).rejects.toMatchObject({ status: 400 })
  vi.setSystemTime(now.getTime() + 7 * 86400000)
  await expect(send(event(input))).rejects.toMatchObject({ status: 410 })
})
it('登録用URL・確認コードは一度だけ使え、後日メールで再訪・ログアウトできる', async () => {
  const { jar, payload, partner } = await register()
  expect(partner.status).toBe('active')
  expect(await load(partner.code)).toMatchObject({ offer: true })
  await expect(send(event(payload))).rejects.toMatchObject({ status: 410 })
  await expect(confirm(event(payload))).rejects.toMatchObject({ status: 400 })
  await expect(invite(partner.id)).rejects.toMatchObject({ status: 409 })
  const session = () => portal(event({}, '', jar))
  expect(await (await session()).json()).toEqual({
    publicName,
    loginMethod: 'email',
    url: referralUrl(partner.code),
    recipients: [],
    more: false
  })
  const other = new Map<string, string>()
  await confirm(event(await requestCode({ email }), '', other))
  await expect(session()).rejects.toMatchObject({ status: 401 })
  await logout(event({}, '', other))
  await expect(portal(event({}, '', other))).rejects.toMatchObject({ status: 401 })
  await confirm(event(await requestCode({ email }), '', jar))
  vi.setSystemTime(now.getTime() + 7 * 86400000)
  await expect(session()).rejects.toMatchObject({ status: 401 })
})
function googleClaims() {
  return {
    uid: 'partner-google',
    email: 'Partner@Example.test',
    email_verified: true,
    auth_time: Math.floor(Date.now() / 1000),
    firebase: { sign_in_provider: 'google.com' }
  }
}
function google(jar: Jar, invite?: string, claims = googleClaims()) {
  verifyIdToken.mockResolvedValueOnce(claims)
  return confirm(
    event(
      { method: 'google', invite, publicName, email: 'ignored@example.test' },
      'google-id-token',
      jar
    )
  )
}

it('Googleで招待を一度だけ使い、一般会員の作成やコード送信なしで同じマイページに戻れる', async () => {
  const link = await invite()
  const jar: Jar = new Map()
  await google(jar, link.invite)
  expect(verifyIdToken).toHaveBeenCalledWith('google-id-token', true)
  expect(await db.select().from(schema.users)).toHaveLength(3)
  const [saved] = await db.select().from(schema.referralAccounts)
  expect(saved).toMatchObject({ email, googleFirebaseUid: 'partner-google', inviteHash: null })
  const partner = await getReferral(link.id)
  expect(partner).toMatchObject({ status: 'active', publicName })
  expect(await load(partner.code)).toMatchObject({ offer: true })
  const home = {
    publicName,
    url: referralUrl(partner.code),
    loginMethod: 'google',
    recipients: [],
    more: false
  }
  expect(await (await portal(event({}, '', jar))).json()).toEqual(home)
  await expect(google(new Map(), link.invite)).rejects.toMatchObject({ status: 410 })
  await send(event({ email }))
  expect(delivery).not.toHaveBeenCalled()
  await expect(
    google(new Map(), undefined, { ...googleClaims(), uid: 'other' })
  ).rejects.toMatchObject({ status: 403 })
  const next: Jar = new Map()
  await google(next)
  await expect(portal(event({}, '', jar))).rejects.toMatchObject({ status: 401 })
  expect(await (await portal(event({}, '', next))).json()).toEqual(home)
  await logout(event({}, '', next))
  await expect(portal(event({}, '', next))).rejects.toMatchObject({ status: 401 })
  await updateReferral(
    link.id,
    referralInput({ ...partner, status: 'paused' }),
    partner.revision,
    admin
  )
  await expect(google(new Map())).rejects.toMatchObject({ status: 403 })
})

it('Google認証の欠落・失効・別プロバイダ・未確認メール・古い認証では公開しない', async () => {
  const link = await invite()
  const body = {
    method: 'google',
    publicName,
    invite: link.invite,
    uid: 'forged',
    email,
    email_verified: true
  }
  const jar: Jar = new Map()
  await expect(confirm(event(body, '', jar))).rejects.toMatchObject({ status: 401 })
  await expect(
    confirm(event(body, 'token', jar, '', 'https://example.test'))
  ).rejects.toMatchObject({ status: 403 })
  verifyIdToken.mockRejectedValueOnce(new Error('revoked'))
  await expect(confirm(event(body, 'token', jar))).rejects.toMatchObject({ status: 401 })
  for (const change of [
    { firebase: { sign_in_provider: 'password' } },
    { email_verified: false },
    { email: '' },
    { auth_time: googleClaims().auth_time - 301 },
    { auth_time: undefined }
  ]) {
    verifyIdToken.mockResolvedValueOnce({ ...googleClaims(), ...change })
    await expect(confirm(event(body, 'token', jar))).rejects.toMatchObject({ status: 401 })
  }
  expect(jar.size).toBe(0)
  expect((await getReferral(link.id)).status).toBe('draft')
  await google(jar, link.invite)
})

it('既存メール登録に同じアドレスのGoogleログインを自動で紐付けない', async () => {
  const existing = await register()
  const link = await invite()
  await expect(google(new Map())).rejects.toMatchObject({ status: 403 })
  await expect(google(new Map(), link.invite)).rejects.toMatchObject({ status: 409 })
  expect((await getReferral(link.id)).status).toBe('draft')
  await confirm(event(await requestCode({ email }), '', existing.jar))
  expect(await (await portal(event({}, '', existing.jar))).json()).toMatchObject({
    loginMethod: 'email'
  })
})

it('Google登録でも再発行・期限・二重登録を検査し、途中のメール確認コードを失効させる', async () => {
  const first = await invite()
  const second = await invite(first.id)
  await expect(google(new Map(), first.invite)).rejects.toMatchObject({ status: 410 })
  const code = await requestCode({ invite: second.invite, email: 'other@example.test', publicName })
  await google(new Map(), second.invite)
  await expect(confirm(event(code))).rejects.toMatchObject({ status: 400 })
  const other = await invite()
  await expect(
    google(new Map(), other.invite, { ...googleClaims(), email: 'changed@example.test' })
  ).rejects.toMatchObject({ status: 409 })
  vi.setSystemTime(now.getTime() + 7 * 86400000)
  await expect(
    google(new Map(), other.invite, { ...googleClaims(), uid: 'new', email: 'new@example.test' })
  ).rejects.toMatchObject({ status: 410 })
  expect((await getReferral(other.id)).status).toBe('draft')
})

it('送信失敗を通知し、再送上限と未登録の再訪を扱う', async () => {
  const { invite: token } = await invite()
  const data = { email, invite: token, publicName }
  delivery.mockRejectedValueOnce(new Error('unavailable'))
  await expect(send(event(data))).rejects.toMatchObject({ status: 503 })
  for (let i = 0; i < 4; i++) await send(event(data))
  await expect(send(event(data))).rejects.toMatchObject({ status: 429 })
  const result = await send(event({ email: 'unknown@example.test' }))
  expect(Object.keys(await result.json())).toEqual(['challengeId'])
  expect(delivery).toHaveBeenCalledTimes(5)
})
it('ニックネームだけで受け取れ、公開中の紹介元本人だけが3項目を閲覧できる', async () => {
  const a = await register(),
    b = await register('second@example.test')
  await expect(portal(event({ id: a.partner.id }, admin))).rejects.toMatchObject({ status: 401 })
  await expect(claim(event(a.body))).rejects.toMatchObject({ status: 401 })
  await expect(claim(event(a.body, admin))).rejects.toMatchObject({ status: 403 })
  await expect(claim(event({ ...a.body, nickname: '   ' }, uid))).rejects.toMatchObject({
    status: 400
  })
  await expect(claim(event({ ...a.body, publicName: '異なる相手' }, uid))).rejects.toMatchObject({
    status: 409
  })
  await expect(
    claim(event({ ...a.body, nickname: 'mail@example.test' }, uid))
  ).rejects.toMatchObject({ status: 400 })
  await expect(claim(event({ ...a.body, code: 'f'.repeat(24) }, uid))).rejects.toMatchObject({
    status: 404
  })
  expect(await db.select().from(schema.referralClaims)).toHaveLength(0)
  await claim(event(a.body, uid))
  const list = await portal(event({}, '', a.jar))
  expect(list.headers.get('cache-control')).toBe('no-store')
  expect((await list.json()).recipients).toEqual([
    { nickname: 'ココ', receivedOn: '2026/1/31', status: '利用期間中' }
  ])
  const other = await portal(event({}, '', b.jar, '?id=' + a.partner.id))
  expect((await other.json()).recipients).toEqual([])
  await expect(claim(event(b.body, uid))).rejects.toMatchObject({ status: 409 })
  await updateReferral(
    a.partner.id,
    referralInput({ ...a.partner, status: 'paused' }),
    a.partner.revision,
    admin
  )
  await expect(portal(event({}, '', a.jar))).rejects.toMatchObject({ status: 401 })
  await expect(claim(event(a.body, 'other'))).rejects.toMatchObject({ status: 404 })
  expect((await getBillingOverview(uid)).remaining).toBe(60)
})
it('Plusを重複なく付与し、4話で枠を実際に使い、翌月末の同時刻に無料へ戻る', async () => {
  const { body } = await register()
  await db.insert(schema.episodeAchievements).values(
    [1, 2, 3].map((n) => ({
      id: randomUUID(),
      uid,
      characterId: 'aoi' as const,
      episodeId: 'aoi-' + n,
      version: 1,
      clearedAt: now
    }))
  )
  await db
    .insert(schema.characterRelationships)
    .values({ id: uid + ':aoi', uid, characterId: 'aoi', version: 1, earned: 100 })
  const play = (id: string) =>
    createPractice(uid, id, 'adventure', null, {
      version: 1,
      characterId: 'aoi',
      episodeId: 'aoi-4',
      turns: 3
    })
  expect(await play(randomUUID())).toBe('purchase')
  const results = await Promise.all([claim(event(body, uid)), claim(event(body, uid))])
  const receipts = await Promise.all(results.map((r) => r.json()))
  expect(receipts.map((r) => r.alreadyClaimed).sort()).toEqual([false, true])
  const end = '2026-02-27T16:20:00.000Z'
  expect(nextReferralMonth(new Date('2028-01-31T14:00:00Z')).toISOString()).toBe(
    '2028-02-29T14:00:00.000Z'
  )
  expect(receipts[0].expiresAt).toBe(end)
  expect(await (await eligibility(event({}, uid))).json()).toEqual({ expiresAt: end, blocked: '' })
  const state = await getBillingOverview(uid)
  expect(state).toMatchObject({
    remaining: PLUS_CREDITS,
    subscription: null,
    referralPlusExpiresAt: end
  })
  expect(hasPaidPracticeAccess(state)).toBe(true)
  const id = randomUUID()
  expect(await play(id)).toBe(true)
  expect(
    (
      await reservePracticeTurn({
        id,
        uid,
        requestId: randomUUID(),
        text: 'こんにちは',
        expectedTurn: 0
      })
    ).status
  ).toBe('ready')
  expect((await getBillingOverview(uid)).remaining).toBe(59)
  vi.setSystemTime(new Date(end))
  expect(await play(randomUUID())).toBe('purchase')
  await claim(event(body, uid))
  expect(await db.select().from(schema.creditGrants)).toHaveLength(1)
  expect(await db.select().from(schema.referralClaims)).toHaveLength(1)
  expect(await db.select().from(schema.billingSubscriptions)).toHaveLength(0)
  expect((await getBillingOverview(uid)).remaining).toBe(10)
})
it('既存リンクを引き継ぎ、契約中・決済中と受付停止中は新たに受け取れない', async () => {
  const draft = await createReferral(
    { publicName, name: '管理名', memo: '', status: 'draft', message: '紹介文' },
    admin
  )
  const active = await updateReferral(
    draft.id,
    referralInput({ ...draft, status: 'active' }),
    draft.revision,
    admin
  )
  expect(await load(active.code)).not.toHaveProperty('offer')
  const { body, partner } = await register(email, active.id)
  expect(partner.code).toBe(active.code)
  expect(partner.message).toBe(active.message)
  await db.insert(schema.billingSubscriptions).values({
    id: 'paid',
    uid,
    status: 'active',
    periodStart: now,
    periodEnd: nextReferralMonth(now)
  })
  await db.insert(schema.billingCheckouts).values({
    id: randomUUID(),
    uid: 'other',
    product: 'plus',
    status: 'open',
    expiresAt: nextReferralMonth(now)
  })
  await expect(claim(event(body, uid))).rejects.toMatchObject({ status: 409 })
  await expect(claim(event(body, 'other'))).rejects.toMatchObject({ status: 409 })
  expect((await (await eligibility(event({}, uid))).json()).blocked).toContain('Plus')
  expect((await (await eligibility(event({}, 'other'))).json()).blocked).toContain('手続き中')
  vi.stubEnv('REFERRALS_ENABLED', 'false')
  await expect(claim(event(body, uid))).rejects.toMatchObject({ status: 503 })
  expect(await db.select().from(schema.creditGrants)).toHaveLength(0)
})

it('受取者が30人を超えても本人の一覧だけを日付順に表示し、期限後は終了とする', async () => {
  const a = await register()
  const people = Array.from({ length: 31 }, (_, i) => ({
    uid: 'demo-' + i,
    id: randomUUID(),
    nickname: '仮名' + i,
    at: new Date(now.getTime() - i * 86400000)
  }))
  await db.insert(schema.users).values(people.map((p) => ({ firebaseUid: p.uid })))
  await db.insert(schema.creditGrants).values(
    people.map((p) => ({
      id: p.id,
      uid: p.uid,
      kind: 'plus' as const,
      units: 60,
      startsAt: p.at,
      expiresAt: nextReferralMonth(p.at)
    }))
  )
  await db.insert(schema.referralClaims).values(
    people.map((p) => ({
      uid: p.uid,
      grantId: p.id,
      partnerId: a.partner.id,
      nickname: p.nickname,
      claimedAt: p.at,
      partnerPublicName: publicName
    }))
  )
  const list = async (page: number) => (await portal(event({}, '', a.jar, '?page=' + page))).json()
  const first = await list(1)
  expect(first.more).toBe(true)
  expect(first.recipients).toHaveLength(30)
  expect(first.recipients[0].nickname).toBe('仮名0')
  expect((await list(2)).recipients).toEqual([
    { nickname: '仮名30', receivedOn: '2026/1/1', status: '利用期間中' }
  ])
  vi.setSystemTime(now.getTime() + 2 * 86400000)
  expect((await list(2)).recipients[0].status).toBe('終了')
})
it('同じメールの二重登録と停止前の認証状態の再利用を防止する', async () => {
  const a = await register()
  const other = await invite()
  const conflict = await requestCode({ email, invite: other.invite, publicName })
  await expect(confirm(event(conflict))).rejects.toMatchObject({ status: 409 })
  expect((await getReferral(other.id)).status).toBe('draft')
  const login = await requestCode({ email })
  const paused = await updateReferral(
    a.partner.id,
    referralInput({ ...a.partner, status: 'paused' }),
    a.partner.revision,
    admin
  )
  await updateReferral(
    a.partner.id,
    referralInput({ ...a.partner, status: 'active' }),
    paused.revision,
    admin
  )
  await expect(confirm(event(login))).rejects.toMatchObject({ status: 400 })
  await expect(portal(event({}, '', a.jar))).rejects.toMatchObject({ status: 401 })
})
