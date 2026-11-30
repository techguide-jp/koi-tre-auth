import { describe, expect, it } from 'vitest'
import { readAnalyticsExclusion } from './analytics-preference'

describe('検証用ブラウザーの計測除外', () => {
  it('固定の除外設定を保存し、明示的なonでだけ戻す', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => {
        values.set(k, v)
      },
      removeItem: (k: string) => {
        values.delete(k)
      }
    }
    expect(readAnalyticsExclusion(new URL('https://app.koi-tre.com/?analytics=off'), storage)).toBe(
      true
    )
    expect(readAnalyticsExclusion(new URL('https://app.koi-tre.com/topics'), storage)).toBe(true)
    expect([...values.values()]).toEqual(['1'])
    expect(readAnalyticsExclusion(new URL('https://app.koi-tre.com/?analytics=on'), storage)).toBe(
      false
    )
    expect(readAnalyticsExclusion(new URL('https://app.koi-tre.com/'), storage)).toBe(false)
  })
  it('保存が禁止されても検証対象のページでは送信しない', () => {
    const storage = {
      getItem() {
        throw new Error('blocked')
      },
      setItem() {
        throw new Error('blocked')
      },
      removeItem() {
        throw new Error('blocked')
      }
    }
    expect(readAnalyticsExclusion(new URL('https://app.koi-tre.com/?analytics=off'), storage)).toBe(
      true
    )
  })
})
