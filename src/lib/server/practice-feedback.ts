import {
  analysisAspects,
  PRACTICE_TURNS,
  MAX_PRACTICE_TURNS,
  type PracticeAnalysis,
  type PracticeAssessment,
  type PracticeEvidence,
  type PracticeFeedback
} from '$lib/practice'

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid practice analysis')
  return value as Record<string, unknown>
}
function text(value: unknown, max = 2000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0'))
    throw new Error('Invalid practice analysis text')
  return value.trim()
}
function list(value: unknown, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max)
    throw new Error('Invalid practice analysis list')
  return value
}
function evidence(value: unknown, userTexts: string[]): PracticeEvidence {
  const item = record(value)
  const turn = item.turn
  const quote = text(item.quote, 1000)
  if (
    typeof turn !== 'number' ||
    !Number.isInteger(turn) ||
    turn < 1 ||
    turn > userTexts.length ||
    !userTexts[turn - 1].includes(quote)
  )
    throw new Error('Analysis quote does not match conversation')
  return { turn, quote }
}
function citations(value: unknown, userTexts: string[], min = 1) {
  return list(value, min, userTexts.length).map((item) => evidence(item, userTexts))
}
function parseAnalysis(value: unknown, userTexts: string[]): PracticeAnalysis {
  const item = record(value)
  if (
    ![2, 3].includes(Number(item.version)) ||
    ![1, PRACTICE_TURNS, MAX_PRACTICE_TURNS].includes(userTexts.length)
  )
    throw new Error('Invalid practice analysis version')
  const strengths = list(item.strengths, 0, 3).map((value) => {
    const point = record(value)
    return {
      title: text(point.title, 100),
      observation: text(point.observation),
      evidence: citations(point.evidence, userTexts)
    }
  })
  const improvements = list(item.improvements, 0, 3).map((value) => {
    const point = record(value)
    return {
      title: text(point.title, 100),
      observation: text(point.observation),
      suggestion: text(point.suggestion),
      evidence: citations(point.evidence, userTexts)
    }
  })
  const aspects = list(item.aspects, analysisAspects.length, analysisAspects.length).map(
    (value) => {
      const aspect = record(value)
      const definition = analysisAspects.find(({ id }) => id === aspect.id)
      if (!definition) throw new Error('Invalid analysis aspect')
      return {
        id: definition.id,
        observation: text(aspect.observation),
        evidence: citations(aspect.evidence, userTexts, 0)
      }
    }
  )
  if (new Set(aspects.map(({ id }) => id)).size !== analysisAspects.length)
    throw new Error('Duplicate analysis aspect')
  const analyzed =
    item.version === 3 ? userTexts.length : Math.min(PRACTICE_TURNS, userTexts.length)
  let turnEntries = item.turns
  if (analyzed === 1 && Array.isArray(turnEntries) && turnEntries.length === PRACTICE_TURNS) {
    // 旧Difyの最低3件制約に対応し、全件の引用を照合してから体験の1件だけを保存する。
    for (const entry of turnEntries) evidence(entry, userTexts)
    turnEntries = turnEntries.slice(0, 1)
  }
  const turns = list(turnEntries, analyzed, analyzed).map((value) => {
    const turn = record(value)
    const rewrite = text(turn.rewrite)
    const alternative = turn.alternative == null ? undefined : record(turn.alternative)
    const alternate = alternative
      ? {
          purpose: text(alternative.purpose, 80),
          rewrite: text(alternative.rewrite),
          reason: text(alternative.reason)
        }
      : undefined
    return {
      ...evidence(turn, userTexts),
      observation: text(turn.observation),
      rewrite,
      reason: text(turn.reason),
      ...(turn.rewritePurpose === undefined
        ? {}
        : { rewritePurpose: text(turn.rewritePurpose, 80) }),
      // 任意の別案が主案と重複しても、根拠を検証済みの分析全体は失敗させない。
      ...(alternate && alternate.rewrite !== rewrite ? { alternative: alternate } : {})
    }
  })
  if (new Set(turns.map(({ turn }) => turn)).size !== analyzed)
    throw new Error('Duplicate analysis turn')
  const next = record(item.nextPractice)
  let development: PracticeAnalysis['development']
  if (item.development != null && userTexts.length === 6) {
    const point = record(item.development)
    // モデルが引用を複数返した場合も全件を照合してから、前半・後半の代表を保存する。
    const beforeQuotes = (
      Array.isArray(point.before) ? list(point.before, 1, 3) : [point.before]
    ).map((quote) => evidence(quote, userTexts))
    const afterQuotes = (Array.isArray(point.after) ? list(point.after, 1, 3) : [point.after]).map(
      (quote) => evidence(quote, userTexts)
    )
    if (beforeQuotes.some((quote) => quote.turn > 3) || afterQuotes.some((quote) => quote.turn < 4))
      throw Error('Invalid development evidence')
    const before = beforeQuotes[0],
      after = afterQuotes.at(-1)!
    development = { observation: text(point.observation), before, after }
  }
  return {
    version: item.version as 2 | 3,
    summary: text(item.summary),
    strengths,
    improvements,
    aspects: analysisAspects.map(({ id }) => aspects.find((aspect) => aspect.id === id)!),
    turns: turns.sort((a, b) => a.turn - b.turn),
    nextPractice: { goal: text(next.goal), example: text(next.example) },
    ...(development ? { development } : {})
  }
}

export function parsePracticeOutput(
  value: unknown,
  userTexts: string[],
  final: boolean,
  assessment: PracticeAssessment | null = null
): { reply: string; feedback: PracticeFeedback | null } {
  const output = record(typeof value === 'string' ? JSON.parse(value) : value)
  const reply = text(output.reply)
  if (!final) return { reply, feedback: null }
  const fields = record(output.feedback)
  const quote = text(fields.quote, 1000)
  if (!userTexts.some((original) => original.includes(quote)))
    throw new Error('Feedback quote does not match conversation')
  const analysis =
    fields.analysis === undefined ? undefined : parseAnalysis(fields.analysis, userTexts)
  // 体験の詳細分析が有効で対象が0件のときだけ、空の互換欄を画面と同じ文言で補う。
  const trial = userTexts.length === 1 ? analysis : undefined
  const feedback: PracticeFeedback = {
    strength:
      trial?.strengths.length === 0 &&
      typeof fields.strength === 'string' &&
      !fields.strength.trim()
        ? '今回は、場面の目標に沿うよかった点を確認できませんでした。'
        : text(fields.strength),
    improvement:
      trial?.improvements.length === 0 &&
      typeof fields.improvement === 'string' &&
      !fields.improvement.trim()
        ? '今回の会話では、優先して直す点は見つかりませんでした。'
        : text(fields.improvement),
    quote,
    rewrite: text(fields.rewrite)
  }
  if (analysis) {
    feedback.analysis = analysis
    // LLMが評価モデルや数値を捏造しても、実際のJevレスポンス以外は保存しない。
    if (assessment) feedback.analysis.assessment = assessment
  }
  return { reply, feedback }
}
