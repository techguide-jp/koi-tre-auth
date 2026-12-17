export type GenerationMode = 'trial' | 'turn' | 'final' | 'rehearsal'
type Attempt = { ms: number; tokens: number | null }
export type GenerationMetrics = {
  attempts: Attempt[]
  retry: 'format' | 'timeout' | 'review' | null
}

// 練習単位で1行にまとめ、失敗・再生成も集計に含める。入力や例外本文は渡さない。
export async function monitorGeneration<T>(
  mode: GenerationMode,
  run: (metrics: GenerationMetrics) => Promise<T>
): Promise<T> {
  const start = performance.now()
  const metrics: GenerationMetrics = { attempts: [], retry: null }
  let ok = false
  try {
    const result = await run(metrics)
    ok = true
    return result
  } finally {
    const ms = Math.round(performance.now() - start)
    const log = JSON.stringify({ event: 'practice_generation', mode, ok, ms, ...metrics })
    if (!ok || metrics.retry || (mode === 'trial' && ms > 10000)) console.warn(log)
    else console.info(log)
  }
}

export async function measureDify<T>(
  metrics: GenerationMetrics,
  request: (attempt: Attempt) => Promise<T>
): Promise<T> {
  const attempt: Attempt = { ms: 0, tokens: null }
  metrics.attempts.push(attempt)
  const start = performance.now()
  try {
    return await request(attempt)
  } finally {
    attempt.ms = Math.round(performance.now() - start)
  }
}
