import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultKnowledgeContent, contentHash } from './knowledge-content'
import {
  generatePracticeReply,
  parsePracticeOutput,
  type GeneratePracticeInput
} from './dify-practice'
import { assessedFeedback } from './fixtures/progression-assessment'
import { exampleJevResponse } from './fixtures/practice-analysis'

const input: GeneratePracticeInput = {
  id: 'trial-private-id',
  sceneId: 'adventure',
  adventure: { version: 1, characterId: 'sota', episodeId: 'sota-1', turns: 3, trial: true },
  turns: [],
  text: 'うん、落ち着くね。'
}

const success = (result: unknown, total_tokens: number) => ({
  ok: true,
  json: async () => ({ data: { status: 'succeeded', total_tokens, outputs: { result } } })
})
const good = success({ reply: 'そうだね。', feedback: assessedFeedback(input.text) }, 2100)
const broken = success('{"reply":"test",' + ' '.repeat(11341), 9800)
const logs: string[] = []
beforeEach(() => {
  logs.length = 0
  vi.stubEnv('DIFY_PRACTICE_API_KEY', 'trial-private-key')
  vi.stubEnv('TYPESAFE_API_KEY', '')
  for (const key of ['info', 'warn'] as const)
    vi.spyOn(console, key).mockImplementation((line) => {
      logs.push(line)
    })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('1往復は分析がちょうど1件。通常スキーマと単体の定義も一致する', () => {
  const dsl = readFileSync('dify/koi-tre-practice.yml', 'utf8')
  const schemas = [...dsl.matchAll(/json_schema: \|-\s+(\{[^\n]+\})/g)].map((m) => JSON.parse(m[1]))
  expect(schemas).toHaveLength(2)
  const [trial, normal] = schemas
  expect(normal.schema).toEqual(
    JSON.parse(readFileSync('dify/practice-output.schema.json', 'utf8'))
  )
  expect(normal.schema.$defs.analysis.properties.turns).toMatchObject({ minItems: 1, maxItems: 6 })
  expect(trial.strict).toBe(true)
  expect(trial.schema.properties.feedback).toEqual({ $ref: '#/$defs/feedback' })
  expect(trial.schema.$defs.analysis.properties.turns).toMatchObject({ minItems: 1, maxItems: 1 })
  expect(trial.schema.$defs.turn.properties.turn.enum).toEqual([1])
  expect(trial.schema.$defs.evidence.properties.turn.enum).toEqual([1])
  expect(dsl).toMatch(/total_turns\s+comparison_operator: '='\s+value: '1'/)
  expect(dsl).toMatch(/sourceHandle: 'true'\s+target: trial/)
  expect(dsl).toMatch(/sourceHandle: 'false'\s+target: llm/)
  for (const node of ['trial', 'llm'])
    expect(dsl).toContain(
      'source: ' + node + '\n        sourceHandle: source\n        target: merge'
    )
  expect(dsl).toMatch(/title: 1往復体験\n[^]*?max_tokens: 1800/)
})

it('改善点が0件で要約が空でも、体験の分析と評価の照合を保ったまま一度で返せる', async () => {
  vi.stubEnv('TYPESAFE_API_KEY', 'jev-test')
  const content = defaultKnowledgeContent()
  content.feedbackReview = 'transcript-v1'
  const feedback = assessedFeedback(input.text)
  feedback.improvement = '  '
  const fallback = '今回の会話では、優先して直す点は見つかりませんでした。'
  const calls: string[] = []
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body))
    if (!url.includes('typesafe.ai')) {
      calls.push('generate')
      return {
        ok: true,
        json: async () => ({
          data: {
            status: 'succeeded',
            outputs: {
              policy_hash: body.inputs.policy_hash,
              result: { reply: 'そうだね。', feedback }
            }
          }
        })
      }
    }
    if (!body.questions.overview) return { ok: true, json: async () => exampleJevResponse() }
    calls.push(body.state.feedback.overview.legacy.improvement)
    const confirmed = {
      type: 'choice',
      choice: 'grounded',
      probabilities: { grounded: 0.95, misread: 0.05 }
    }
    return {
      ok: true,
      json: async () => ({
        answers: Object.fromEntries(Object.keys(body.questions).map((k) => [k, confirmed]))
      })
    }
  })
  vi.stubGlobal('fetch', fetch)
  const result = await generatePracticeReply({
    ...input,
    policyOverride: { content, contentHash: contentHash(content) }
  })
  expect(calls).toEqual(['generate', fallback])
  expect(result.feedback?.improvement).toBe(fallback)
  expect(result.feedback?.analysis?.improvements).toEqual([])
  expect(JSON.parse(logs[0]).retry).toBeNull()
})

it('要約が空でも分析の欠落や矛盾、不正な引用は許容しない', () => {
  const feedback = assessedFeedback(input.text)
  const parse = () => parsePracticeOutput({ reply: 'そうだね。', feedback }, [input.text], true)
  feedback.strength = ''
  expect(parse().feedback?.strength).toContain('よかった点を確認できませんでした')
  feedback.analysis!.strengths = [
    { title: '共感', observation: '共感を示している', evidence: [{ turn: 1, quote: input.text }] }
  ]
  expect(parse).toThrow()
  feedback.analysis!.strengths = []
  feedback.analysis!.turns[0].quote = '会話にない発言'
  expect(parse).toThrow('quote')
  delete feedback.analysis
  expect(parse).toThrow()
})

it('補助評価を待たずに生成を開始し、評価は実データのみ保存する', async () => {
  vi.stubEnv('TYPESAFE_API_KEY', 'jev-test')
  let finish!: (value: unknown) => void
  const pending = new Promise<unknown>((resolve) => {
    finish = resolve
  })
  const fetch = vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(good)
  vi.stubGlobal('fetch', fetch)
  const result = generatePracticeReply(input)
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  const scene = JSON.parse(JSON.parse(fetch.mock.calls[1][1].body).inputs.scene)
  expect(scene.assessment).toBeNull()
  expect(scene.coaching.avoid).not.toContain('3件')
  expect(scene.storyContext).toBeUndefined()
  finish({ ok: true, json: async () => exampleJevResponse() })
  const score = (await result).feedback?.analysis?.assessment
  expect(score?.provider).toBe('jev')
  expect(score?.aspects).toHaveLength(5)
  expect(score?.model).not.toBe('fixture-only')
})

it('空白が続く破損JSONから一度だけ回復し、再生成分も集計し会話や識別子を出さない', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(broken).mockResolvedValueOnce(good))
  await generatePracticeReply(input)
  expect(logs).toHaveLength(1)
  expect(JSON.parse(logs[0])).toMatchObject({
    mode: 'trial',
    ok: true,
    retry: 'format',
    attempts: [{ tokens: 9800 }, { tokens: 2100 }]
  })
  for (const value of [input.id, input.text, 'trial-private-key'])
    expect(logs[0]).not.toContain(value)
  const report = execFileSync(process.execPath, ['scripts/report-generation.mjs'], {
    input: JSON.stringify({ message: logs[0] }) + '\n' + JSON.stringify({ type: 'summary' }),
    encoding: 'utf8'
  })
  expect(JSON.parse(report)).toMatchObject({
    requests: 1,
    retries: 1,
    retryPercent: 100,
    knownTokens: 11900,
    missingTokens: 0
  })
})

it('12秒を超えた体験は新しい期限で一度だけ再生成し、再度の形式不備では終了する', async () => {
  const timeout = AbortSignal.timeout.bind(AbortSignal)
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) =>
    ms === 12000 ? timeout(5) : timeout(ms)
  )
  const fetch = vi
    .fn()
    .mockImplementationOnce(
      (url, { signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        })
    )
    .mockResolvedValueOnce(broken)
  vi.stubGlobal('fetch', fetch)
  await expect(generatePracticeReply(input)).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[0][1].signal).not.toBe(fetch.mock.calls[1][1].signal)
  expect(JSON.parse(logs[0])).toMatchObject({
    ok: false,
    retry: 'timeout',
    attempts: [{ tokens: null }, { tokens: 9800 }]
  })
})

it('サーバー側のエラーではリクエストを繰り返さない', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: false })
  vi.stubGlobal('fetch', fetch)
  await expect(generatePracticeReply(input)).rejects.toThrow('Practice generation failed')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(JSON.parse(logs[0])).toMatchObject({
    ok: false,
    retry: null,
    attempts: [{ tokens: null }]
  })
})
