import { createInterface } from 'node:readline'

const groups = new Map()
const percentile = (values, p) =>
  values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1] ?? null

function readEvent(line) {
  const record = JSON.parse(line)
  const message = record.message ?? record.log?.message ?? record.data?.message ?? record
  return typeof message === 'string' ? JSON.parse(message) : message
}

for await (const line of createInterface({ input: process.stdin })) {
  if (!line.includes('practice_generation')) continue
  let event
  try {
    event = readEvent(line)
  } catch {
    continue
  }
  if (
    event?.event !== 'practice_generation' ||
    !['trial', 'turn', 'final', 'rehearsal'].includes(event.mode) ||
    !Array.isArray(event.attempts) ||
    !Number.isFinite(event.ms) ||
    typeof event.ok !== 'boolean'
  )
    continue
  if (!groups.has(event.mode)) groups.set(event.mode, [])
  groups.get(event.mode).push(event)
}

if (!groups.size) {
  console.error('対象の生成ログがありません。期間・取得権限・保持期限を確認してください。')
  process.exitCode = 1
}
for (const [mode, records] of groups) {
  const attempts = records.flatMap((r) => r.attempts)
  const known = attempts.map((a) => a.tokens).filter(Number.isFinite)
  const times = records.filter((r) => r.ok).map((r) => r.ms)
  const retries = records.filter((r) => r.attempts.length > 1).length
  const count = (reason) => records.filter((r) => r.retry === reason).length
  console.log(
    JSON.stringify({
      mode,
      requests: records.length,
      failures: records.length - times.length,
      retries,
      retryPercent: Math.round((1000 * retries) / records.length) / 10,
      byReason: { format: count('format'), timeout: count('timeout'), review: count('review') },
      successP50Ms: percentile(times, 0.5),
      successP95Ms: percentile(times, 0.95),
      attempts: attempts.length,
      knownTokens: known.length ? known.reduce((a, b) => a + b, 0) : null,
      missingTokens: attempts.length - known.length
    })
  )
}
