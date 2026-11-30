import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '../../routes/api/me/practices/[id]/messages/+server'
import { submitPracticeMessage } from './practice-service'

vi.mock('./practice-service', () => ({
  submitPracticeMessage: vi.fn().mockResolvedValue({ session: null, pending: false })
}))
vi.mock('./request-auth', () => ({
  requireFirebaseUser: async (request: Request) => ({
    uid: request.headers.get('x-fixture-user') ?? 'customer-fixture',
    email: 'operator@example.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' }
  })
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('PRACTICE_ENABLED', 'true')
  vi.stubEnv('DIFY_PRACTICE_API_KEY', 'test-fixture')
  vi.stubEnv('KOITRE_ADMIN_UIDS', 'admin-fixture')
  vi.stubEnv('KOITRE_ADMIN_GOOGLE_EMAILS', '')
})
afterEach(() => vi.unstubAllEnvs())

describe('サーバーでの運営者計測除外', () => {
  it.each(['uid', 'google'])(
    '%sで指定した管理者が計測IDを直接渡しても質問だけを保存する',
    async (kind) => {
      if (kind === 'google') vi.stubEnv('KOITRE_ADMIN_GOOGLE_EMAILS', 'operator@example.test')
      const uid = kind === 'uid' ? 'admin-fixture' : 'google-admin-fixture'
      await send(uid)
      expect(submitPracticeMessage).toHaveBeenCalledWith(
        expect.objectContaining({ uid, adminPlay: true }),
        null
      )
    }
  )

  it('一般利用者の計測情報は継続して練習イベントへ渡す', async () => {
    await send('customer-fixture')
    expect(submitPracticeMessage).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'customer-fixture', adminPlay: false }),
      { clientId: '123456.1793510000', sessionId: '1793510000' }
    )
  })
})

async function send(uid: string) {
  const request = new Request(
    'https://app.koi-tre.com/api/me/practices/00000000-0000-4000-8000-000000000001/messages',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-fixture-user': uid },
      body: JSON.stringify({
        requestId: '00000000-0000-4000-8000-000000000002',
        text: 'こんにちは',
        expectedTurn: 0,
        analyticsContext: { clientId: '123456.1793510000', sessionId: '1793510000' }
      })
    }
  )
  await POST({ request, params: { id: '00000000-0000-4000-8000-000000000001' } } as Parameters<
    typeof POST
  >[0])
}
