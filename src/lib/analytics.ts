import { startPublicDwell } from './public-dwell'
import { getGoogleAnalyticsClientId, logEvent, setUserId } from 'firebase/analytics'
import { getAnalyticsUserId, readAnalyticsContext } from './analytics-context'
import {
  analytics,
  excludeAnalyticsBrowser,
  setBrowserAnalyticsEnabled,
  isAnalyticsBrowserExcluded
} from './firebaseConfig'
import { readPromotionQuery } from './promotion'

let requestedUserUid: string | null = null
let sessionUid: string | null | undefined
let sessionRevision = 0
let sessionTask: Promise<void> | undefined
let state: 'pending' | 'collecting' | 'excluded' = 'pending'
let collectionEnabled = false
let privatePage = typeof location !== 'undefined' && isPrivatePage(location.pathname)
let pendingEvents: [string, Record<string, string | number> | undefined][] = []

function isPrivatePage(path: string) {
  return (
    path === '/admin' ||
    path.startsWith('/admin/') ||
    path === '/partner' ||
    path.startsWith('/partner/')
  )
}

export async function canMeasureReferral() {
  if (!sessionTask) return false
  await sessionTask
  const localFixture =
    import.meta.env.DEV &&
    import.meta.env.VITE_REFERRAL_TEST_MODE === 'true' &&
    import.meta.env.VITE_PROJECT_ID?.startsWith('demo-') === true
  return (
    state === 'collecting' &&
    !privatePage &&
    !isAnalyticsBrowserExcluded() &&
    (collectionEnabled || localFixture)
  )
}

export function configureAnalyticsSession(uid: string | null, isInternal: () => Promise<boolean>) {
  if (sessionUid === uid && sessionTask) return sessionTask
  const revision = ++sessionRevision
  if (sessionUid !== undefined) pendingEvents = []
  sessionUid = uid
  state = 'pending'
  collectionEnabled = false
  setBrowserAnalyticsEnabled(false)
  sessionTask = (async () => {
    try {
      const internal = uid ? await isInternal() : false
      if (revision !== sessionRevision) return
      if (internal) excludeAnalyticsBrowser()
      state = internal ? 'excluded' : 'collecting'
      collectionEnabled = setBrowserAnalyticsEnabled(!internal && !privatePage)
      await setAnalyticsUser(internal ? null : uid)
      if (revision !== sessionRevision) return
      const events = pendingEvents
      pendingEvents = []
      for (const [name, params] of events) trackEvent(name, params)
    } catch {
      // 判定不能を一般訪問として補わず、アプリの利用だけを継続する。
      if (revision === sessionRevision) {
        state = 'excluded'
        pendingEvents = []
      }
    }
  })()
  return sessionTask
}

export function trackEvent(eventName: string, params?: Record<string, string | number>) {
  if (privatePage || state === 'excluded') return
  if (state === 'pending') {
    if (pendingEvents.length < 20) pendingEvents.push([eventName, params])
    return
  }
  if (!analytics || !collectionEnabled) return
  try {
    logEvent(analytics, eventName, params)
    if (eventName === 'page_view') startPublicDwell(import.meta.env.VITE_MEASUREMENT_ID)
  } catch {
    // 計測に失敗してもログインやアプリの利用を妨げない。
  }
}

function pageUrl(value: string, includeCampaign = false) {
  if (!value) return ''
  try {
    const url = new URL(value, window.location.origin)
    if (isPrivatePage(url.pathname)) return ''
    const campaign = includeCampaign ? readPromotionQuery(url.searchParams) : ''
    return `${url.origin}${url.pathname}${campaign ? `?${campaign}` : ''}`
  } catch {
    return ''
  }
}

export function trackPageView(url: URL, referrer: string) {
  privatePage = isPrivatePage(url.pathname)
  if (state === 'collecting') collectionEnabled = setBrowserAnalyticsEnabled(!privatePage)
  // 運営者と紹介元の専用画面は計測対象から外し、登録リンクも送信しない。
  if (isPrivatePage(url.pathname)) return
  trackEvent('page_view', {
    page_location: pageUrl(url.href, true),
    page_path: url.pathname,
    page_referrer: pageUrl(referrer),
    page_title: document.title
  })
}

export async function setAnalyticsUser(uid: string | null) {
  if (!analytics) return
  requestedUserUid = uid
  try {
    const userId = uid ? await getAnalyticsUserId(uid) : null
    if (requestedUserUid === uid) setUserId(analytics, userId)
  } catch {
    // 個人情報を代替 ID として送信しない。
  }
}

export function trackLogin(method: string) {
  trackEvent('login', { method })
}

export function trackSignup(method: string) {
  trackEvent('sign_up', { method })
}

export async function getAnalyticsContext() {
  if (!analytics || !collectionEnabled || state !== 'collecting' || privatePage) return null
  const revision = sessionRevision

  const timers: ReturnType<typeof setTimeout>[] = []
  function within<T>(promise: Promise<T>, timeoutMs: number) {
    return Promise.race([
      promise,
      new Promise<undefined>((resolve) => {
        timers.push(setTimeout(() => resolve(undefined), timeoutMs))
      })
    ])
  }

  try {
    const clientId = await within(getGoogleAnalyticsClientId(analytics), 800)
    if (!clientId || revision !== sessionRevision) return null
    const gtag = (
      window as Window & {
        gtag?: (
          command: 'get',
          id: string,
          field: 'session_id',
          callback: (value: unknown) => void
        ) => void
      }
    ).gtag
    if (!gtag) return readAnalyticsContext({ clientId })

    const sessionId = await within(
      new Promise<unknown>((resolve) => {
        gtag('get', import.meta.env.VITE_MEASUREMENT_ID, 'session_id', resolve)
      }),
      300
    )
    if (revision !== sessionRevision || !collectionEnabled) return null
    return readAnalyticsContext({ clientId, sessionId: sessionId ? String(sessionId) : undefined })
  } catch {
    return null
  } finally {
    timers.forEach(clearTimeout)
  }
}
