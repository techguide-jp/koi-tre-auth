export const EMAIL_VERIFICATION_MESSAGE =
  '入力したメールアドレスで受信できない可能性があります。入力間違いがないか確認してください。'

const VERIFY_URL = 'https://email-check.techguide.jp/api/v1/email/verify'

export async function isEmailRejected(email: string): Promise<boolean> {
  const key = process.env.EMAIL_VERIFIER_API_KEY?.trim()
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return false

  try {
    const response = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000)
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      return false
    }

    const result: unknown = await response.json()
    return (
      typeof result === 'object' &&
      result !== null &&
      'status' in result &&
      result.status === 'likely_invalid' &&
      'reason' in result &&
      (result.reason === 'recipient_not_found' || result.reason === 'null_mx') &&
      'cached' in result &&
      typeof result.cached === 'boolean'
    )
  } catch {
    // 検査APIの障害で受付が止まらないよう、判定できなければ後続処理を続ける。
    return false
  }
}
