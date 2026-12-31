// One foreground-time sample per observed public navigation. No persistent identifier.
let finishDwell: (() => void) | undefined

export function startPublicDwell(measurementId: string | undefined) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  try {
    finishDwell?.()
    const { origin, hostname, pathname } = window.location
    if (
      measurementId !== 'G-WSZMFRPKKP' ||
      !['app.koi-tre.com'].includes(hostname) ||
      !/^\/(topics|about|contact|guides|counter|sverdle|sverdle\/how-to-play)?$/.test(pathname) ||
      origin !== 'https://' + hostname
    )
      return
    const disabled = () =>
      navigator.doNotTrack === '1' ||
      Reflect.get(navigator, 'globalPrivacyControl') === true ||
      Reflect.get(window, 'ga-disable-' + measurementId) === true
    if (disabled()) return
    const controller = new AbortController()
    const options = { signal: controller.signal }
    let start = document.visibilityState === 'visible' ? performance.now() : null
    let elapsed = 0
    let visible = start !== null
    let timer: number | undefined
    const pause = () => {
      if (start !== null) elapsed += Math.max(0, performance.now() - start)
      start = null
    }
    const finish = () => {
      if (controller.signal.aborted) return
      controller.abort()
      window.clearInterval(timer)
      finishDwell = undefined
      pause()
      try {
        const tag = Reflect.get(window, 'gtag')
        if (!visible || disabled() || typeof tag !== 'function') return
        // The group is scoped to this one event, not the page view or the tag configuration.
        tag('event', 'public_page_dwell', {
          send_to: measurementId,
          transport_type: 'beacon',
          page_location: origin + pathname,
          page_path: pathname,
          page_title: 'Public page',
          page_referrer: '',
          content_group: 'dwell_v1_' + Math.min(86400, Math.floor(elapsed / 1000))
        })
      } catch {
        // Analytics must never interrupt navigation.
      }
    }
    const route = () => {
      if (window.location.pathname !== pathname) finish()
    }
    finishDwell = finish
    window.addEventListener('pagehide', finish, options)
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState !== 'visible') pause()
        else if (start === null) {
          visible = true
          start = performance.now()
        }
      },
      options
    )
    const navigation = Reflect.get(window, 'navigation')
    if (navigation?.addEventListener)
      navigation.addEventListener('currententrychange', route, options)
    else timer = window.setInterval(route, 500)
  } catch {
    // This measurement is optional on older browsers.
  }
}
