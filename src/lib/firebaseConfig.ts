import { browser } from '$app/env'
import { initializeApp } from 'firebase/app'
import {
  initializeAnalytics,
  setAnalyticsCollectionEnabled,
  type Analytics
} from 'firebase/analytics'
import {
  browserPopupRedirectResolver,
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
  type Auth
} from 'firebase/auth'
import { analyticsExclusionKey, readAnalyticsExclusion } from './analytics-preference'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_API_KEY,
  authDomain: import.meta.env.VITE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_APP_ID,
  measurementId: import.meta.env.VITE_MEASUREMENT_ID
}

const app = initializeApp(firebaseConfig)
let analytics: Analytics | undefined
let excluded = false
if (browser) {
  let storage: Storage | undefined
  try {
    storage = localStorage
  } catch {
    /* 保存禁止でもページ内の除外を維持する。 */
  }
  excluded = readAnalyticsExclusion(new URL(location.href), storage)
}

export function excludeAnalyticsBrowser() {
  excluded = true
  try {
    localStorage.setItem(analyticsExclusionKey, '1')
  } catch {
    /* 次回検証時も除外URLを使う。 */
  }
}
export const isAnalyticsBrowserExcluded = () => excluded

// 初回認証と管理者判定が済むまでSDKを初期化せず、自動イベントも外部利用へ混ぜない。
export function setBrowserAnalyticsEnabled(enabled: boolean) {
  if (!browser || !import.meta.env.PROD || !/^(app\.|www\.)?koi-tre\.com$/.test(location.hostname))
    return false
  const collect = enabled && !excluded
  try {
    if (collect && !analytics)
      analytics = initializeAnalytics(app, { config: { send_page_view: false } })
    if (analytics) setAnalyticsCollectionEnabled(analytics, collect)
    return collect && !!analytics
  } catch {
    console.warn('利用状況の計測を初期化できませんでした。')
    return false
  }
}
const auth: Auth | null = browser ? getAuth(app) : null
// ローカル検証専用。デモプロジェクト以外や本番ビルドでは接続しない。
function connectDemoAuth(instance: Auth) {
  if (
    import.meta.env.DEV &&
    firebaseConfig.projectId?.startsWith('demo-') &&
    import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL
  ) {
    connectAuthEmulator(instance, import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL, {
      disableWarnings: true
    })
  }
}
if (auth) connectDemoAuth(auth)

// 紹介元の認証で会員のログイン状態を切り替えたり、会員プロフィールを同期したりしない。
let partnerAuth: Auth | undefined
export async function getPartnerGoogleToken() {
  if (!partnerAuth) {
    partnerAuth = initializeAuth(initializeApp(firebaseConfig, 'referral-partner'), {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver
    })
    connectDemoAuth(partnerAuth)
  }
  const google = new GoogleAuthProvider()
  google.setCustomParameters({ prompt: 'select_account' })
  const result = await signInWithPopup(partnerAuth, google)
  try {
    return await result.user.getIdToken()
  } finally {
    await signOut(partnerAuth)
  }
}
const provider = browser ? new GoogleAuthProvider() : null

export { auth, provider, analytics }
