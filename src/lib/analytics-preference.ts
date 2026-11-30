export const analyticsExclusionKey = 'koi-tre.analytics-excluded'

export function readAnalyticsExclusion(
  url: URL,
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
) {
  const setting = url.searchParams.get('analytics')
  try {
    if (setting === 'off') storage?.setItem(analyticsExclusionKey, '1')
    if (setting === 'on') storage?.removeItem(analyticsExclusionKey)
    return (
      setting === 'off' || (setting !== 'on' && storage?.getItem(analyticsExclusionKey) === '1')
    )
  } catch {
    return setting === 'off'
  }
}
