import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({
  analytics: {} as object | undefined,
  logEvent: vi.fn(),
  setUserId: vi.fn(),
  getClientId: vi.fn(),
  enable: vi.fn(),
  exclude: vi.fn(),
  isExcluded: vi.fn()
}))

vi.mock('./firebaseConfig', () => ({
  get analytics() {
    return sdk.analytics
  },
  setBrowserAnalyticsEnabled: sdk.enable,
  excludeAnalyticsBrowser: sdk.exclude,
  isAnalyticsBrowserExcluded: sdk.isExcluded
}))
vi.mock('firebase/analytics', () => ({
  logEvent: sdk.logEvent,
  setUserId: sdk.setUserId,
  getGoogleAnalyticsClientId: sdk.getClientId
}))

import {
  getAnalyticsContext,
  canMeasureReferral,
  configureAnalyticsSession,
  setAnalyticsUser,
  trackLogin,
  trackPageView,
  trackSignup
} from './analytics'
import { promotionChannels, promotionUrl } from './promotion'

let fixtureRevision = 0
beforeEach(async () => {
  vi.clearAllMocks()
  sdk.analytics = {}
  sdk.getClientId.mockResolvedValue('123456789.1793510000')
  sdk.enable.mockImplementation((enabled: boolean) => enabled)
  sdk.isExcluded.mockReturnValue(false)
  vi.stubEnv('VITE_REFERRAL_TEST_MODE', 'false')
  vi.stubGlobal('window', { location: { origin: 'https://app.koi-tre.com' } })
  vi.stubGlobal('document', { title: 'Koi-Tre' })
  trackPageView(new URL('https://app.koi-tre.com/'), '')
  await configureAnalyticsSession(`fixture-${++fixtureRevision}`, async () => false)
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('ブラウザ計測', () => {
  it('紹介計測も権限判定を待ち、運営者・管理画面・除外・計測不能を成果に含めない', async () => {
    let resolve!: (value: boolean) => void
    const checking = configureAnalyticsSession(
      'referral-admin',
      () =>
        new Promise((r) => {
          resolve = r
        })
    )
    const allowed = canMeasureReferral()
    resolve(true)
    await checking
    expect(await allowed).toBe(false)
    await configureAnalyticsSession('referral-visitor', async () => false)
    expect(await canMeasureReferral()).toBe(true)
    trackPageView(new URL('https://app.koi-tre.com/admin/referrals'), '')
    expect(await canMeasureReferral()).toBe(false)
    trackPageView(new URL('https://app.koi-tre.com/try'), '')
    sdk.isExcluded.mockReturnValue(true)
    expect(await canMeasureReferral()).toBe(false)
    sdk.isExcluded.mockReturnValue(false)
    sdk.enable.mockReturnValue(false)
    await configureAnalyticsSession('referral-unavailable', async () => false)
    expect(await canMeasureReferral()).toBe(false)
  })

  it('初回権限確認が終わるまで待ち、管理者のページとIDを送信しない', async () => {
    let resolve!: (value: boolean) => void
    const task = configureAnalyticsSession(
      'admin-fixture',
      () =>
        new Promise((r) => {
          resolve = r
        })
    )
    trackPageView(new URL('https://app.koi-tre.com/topics'), '')
    trackLogin('google.com')
    expect(sdk.logEvent).not.toHaveBeenCalled()
    expect(await getAnalyticsContext()).toBeNull()
    resolve(true)
    await task
    expect(sdk.exclude).toHaveBeenCalledOnce()
    expect(sdk.setUserId).toHaveBeenLastCalledWith(sdk.analytics, null)
    expect(sdk.logEvent).not.toHaveBeenCalled()
  })

  it('一般利用者の初回PVは判定後に一度だけ送る', async () => {
    let resolve!: (value: boolean) => void
    const task = configureAnalyticsSession(
      'visitor-fixture',
      () =>
        new Promise((r) => {
          resolve = r
        })
    )
    trackPageView(new URL('https://app.koi-tre.com/topics'), '')
    expect(sdk.logEvent).not.toHaveBeenCalled()
    resolve(false)
    await task
    expect(sdk.logEvent).toHaveBeenCalledTimes(1)
    expect(sdk.logEvent.mock.calls[0][1]).toBe('page_view')
  })

  it('権限取得失敗と古いアカウントの判定を一般利用に置き換えない', async () => {
    let resolve!: (value: boolean) => void
    const old = configureAnalyticsSession(
      'old-fixture',
      () =>
        new Promise((r) => {
          resolve = r
        })
    )
    await configureAnalyticsSession('broken-fixture', async () => {
      throw new Error('unavailable')
    })
    resolve(false)
    await old
    trackLogin('google.com')
    expect(sdk.logEvent).not.toHaveBeenCalled()
    expect(await getAnalyticsContext()).toBeNull()
  })

  it('検証用ブラウザーではイベントとサーバー用IDを返さない', async () => {
    sdk.enable.mockReturnValue(false)
    await configureAnalyticsSession('excluded-browser', async () => false)
    trackLogin('google.com')
    expect(sdk.logEvent).not.toHaveBeenCalled()
    expect(await getAnalyticsContext()).toBeNull()
  })
  it('管理画面の閲覧や管理画面からの参照元を利用者向け計測へ送らない', () => {
    trackPageView(new URL('https://app.koi-tre.com/admin/users?email=private'), '')
    trackPageView(new URL('https://app.koi-tre.com/admin'), '')
    expect(sdk.logEvent).not.toHaveBeenCalled()
    trackPageView(
      new URL('https://app.koi-tre.com/'),
      'https://app.koi-tre.com/admin/users/private-user'
    )
    expect(sdk.logEvent).toHaveBeenCalledWith(
      sdk.analytics,
      'page_view',
      expect.objectContaining({ page_referrer: '' })
    )
  })
  it('紹介元の登録URLとマイページの閲覧を計測せず参照元にも残さない', async () => {
    const invite = new URL('https://app.koi-tre.com/partner/register#private')
    trackPageView(invite, '')
    trackPageView(new URL('https://app.koi-tre.com/partner'), invite.href)
    expect(await canMeasureReferral()).toBe(false)
    expect(sdk.logEvent).not.toHaveBeenCalled()
    trackPageView(new URL('https://app.koi-tre.com/try'), invite.href)
    expect(sdk.logEvent).toHaveBeenCalledWith(
      sdk.analytics,
      'page_view',
      expect.objectContaining({ page_referrer: '' })
    )
  })
  it('紹介用の固定UTMだけを残し、混在する個人情報やフラグメントは送らない', () => {
    const url = new URL(promotionUrl('instagram', 'silence'))
    url.searchParams.set('email', 'private@example.test')
    url.searchParams.set('utm_term', 'private-message')
    url.hash = 'private-fragment'
    trackPageView(url, url.href)
    expect(sdk.logEvent).toHaveBeenCalledWith(
      sdk.analytics,
      'page_view',
      expect.objectContaining({
        page_location: promotionUrl('instagram', 'silence'),
        page_path: '/topics',
        page_referrer: 'https://app.koi-tre.com/topics'
      })
    )
    expect(JSON.stringify(sdk.logEvent.mock.calls)).not.toContain('private')
  })

  it('全紹介チャネルの既知の組み合わせを計測できる', () => {
    for (const channel of Object.keys(promotionChannels) as (keyof typeof promotionChannels)[]) {
      const url = new URL(promotionUrl(channel, 'quick_try'))
      trackPageView(url, '')
      expect(sdk.logEvent.mock.calls.at(-1)?.[2].page_location).toBe(url.href)
    }
  })

  it('既知のcampaignでも任意の紹介元・medium・content・campaignを除外する', () => {
    for (const [key, value] of [
      ['utm_source', 'private-source'],
      ['utm_medium', 'private-medium'],
      ['utm_content', 'private-content'],
      ['utm_campaign', 'private-campaign']
    ]) {
      const url = new URL(promotionUrl('x', 'questions'))
      url.searchParams.set(key, value)
      trackPageView(url, '')
      expect(sdk.logEvent.mock.calls.at(-1)?.[2].page_location).toBe(
        'https://app.koi-tre.com/topics'
      )
    }
    expect(JSON.stringify(sdk.logEvent.mock.calls)).not.toContain('private')
  })

  it('初回・SPA 遷移のページビューから検索パラメーターとフラグメントを除外する', () => {
    trackPageView(new URL('https://app.koi-tre.com/?accessKey=private#secret'), '')
    trackPageView(
      new URL('https://app.koi-tre.com/contact?email=private'),
      'https://app.koi-tre.com/?accessKey=private'
    )
    expect(sdk.logEvent).toHaveBeenCalledTimes(2)
    expect(sdk.logEvent.mock.calls[0][2].page_referrer).toBe('')
    expect(sdk.logEvent.mock.calls[1][2]).toMatchObject({
      page_location: 'https://app.koi-tre.com/contact',
      page_referrer: 'https://app.koi-tre.com/'
    })
    expect(JSON.stringify(sdk.logEvent.mock.calls)).not.toContain('private')
  })

  it('ログイン・新規登録を別イベントとし、User-ID を匿名化してログアウトで解除する', async () => {
    await setAnalyticsUser('test-user')
    expect(sdk.setUserId.mock.calls.at(-1)?.[1]).toMatch(/^[a-f0-9]{64}$/)
    trackLogin('google.com')
    trackSignup('google.com')
    expect(sdk.logEvent.mock.calls.map((call) => call[1])).toEqual(['login', 'sign_up'])
    await setAnalyticsUser(null)
    expect(sdk.setUserId).toHaveBeenLastCalledWith(sdk.analytics, null)
  })

  it('ログアウト直前に開始した匿名化の完了で User-ID を復活させない', async () => {
    const pending = setAnalyticsUser('test-user')
    await setAnalyticsUser(null)
    await pending
    expect(sdk.setUserId).toHaveBeenLastCalledWith(sdk.analytics, null)
  })

  it('session ID を取得できなくても実際の client ID を使う', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', { gtag: vi.fn() })
    const promise = getAnalyticsContext()
    await vi.advanceTimersByTimeAsync(300)
    expect(await promise).toEqual({ clientId: '123456789.1793510000' })
  })

  it('SDK で取得した client ID と session ID を返す', async () => {
    vi.stubGlobal('window', {
      gtag: (_command: string, _id: string, _field: string, callback: (value: number) => void) =>
        callback(1793510000)
    })
    expect(await getAnalyticsContext()).toEqual({
      clientId: '123456789.1793510000',
      sessionId: '1793510000'
    })
  })

  it('SDK がブロックされてもキーのコピーを待たせ続けず、代替 ID も作らない', async () => {
    vi.useFakeTimers()
    sdk.getClientId.mockReturnValue(new Promise(() => {}))
    const promise = getAnalyticsContext()
    await vi.advanceTimersByTimeAsync(800)
    expect(await promise).toBeNull()
  })

  it('計測が無効なら ID を生成せず、イベントも送らない', async () => {
    sdk.analytics = undefined
    trackLogin('google.com')
    expect(await getAnalyticsContext()).toBeNull()
    expect(sdk.getClientId).not.toHaveBeenCalled()
    expect(sdk.logEvent).not.toHaveBeenCalled()
  })
})
