import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({ initialize: vi.fn(() => ({})), enabled: vi.fn() }))
vi.mock('$app/env', () => ({ browser: true }))
vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }))
vi.mock('firebase/analytics', () => ({
  initializeAnalytics: sdk.initialize,
  setAnalyticsCollectionEnabled: sdk.enabled
}))
vi.mock('firebase/auth', () => ({
  getAuth: () => null,
  GoogleAuthProvider: class {},
  connectAuthEmulator: vi.fn()
}))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubEnv('PROD', true)
  vi.stubGlobal('location', new URL('https://app.koi-tre.com/'))
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Firebase SDKの送信前の除外', () => {
  it('判定前には初期化せず、一般訪問と確定した後に一度だけ初期化する', async () => {
    const { setBrowserAnalyticsEnabled } = await import('./firebaseConfig')
    expect(sdk.initialize).not.toHaveBeenCalled()
    setBrowserAnalyticsEnabled(false)
    expect(sdk.initialize).not.toHaveBeenCalled()
    expect(setBrowserAnalyticsEnabled(true)).toBe(true)
    setBrowserAnalyticsEnabled(true)
    expect(sdk.initialize).toHaveBeenCalledOnce()
    setBrowserAnalyticsEnabled(false)
    expect(sdk.enabled).toHaveBeenLastCalledWith(expect.any(Object), false)
  })
  it('検証用URLではSDK自体を初期化しない', async () => {
    vi.stubGlobal('location', new URL('https://app.koi-tre.com/?analytics=off'))
    const { setBrowserAnalyticsEnabled } = await import('./firebaseConfig')
    expect(setBrowserAnalyticsEnabled(true)).toBe(false)
    expect(sdk.initialize).not.toHaveBeenCalled()
  })
  it('運営者判定後は同じブラウザーを再開しない', async () => {
    const { excludeAnalyticsBrowser, setBrowserAnalyticsEnabled } = await import('./firebaseConfig')
    excludeAnalyticsBrowser()
    expect(setBrowserAnalyticsEnabled(true)).toBe(false)
    expect(sdk.initialize).not.toHaveBeenCalled()
  })
  it('本番ビルドでもプレビューのドメインでは初期化しない', async () => {
    vi.stubGlobal('location', new URL('https://koi-tre-fixture.vercel.app/'))
    const { setBrowserAnalyticsEnabled } = await import('./firebaseConfig')
    expect(setBrowserAnalyticsEnabled(true)).toBe(false)
    expect(sdk.initialize).not.toHaveBeenCalled()
  })
})
