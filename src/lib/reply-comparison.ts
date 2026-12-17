import type { PracticeAnalysis } from './practice'

export function suggestedTurn(analysis?: PracticeAnalysis) {
  if (!analysis) return
  const { turns, improvements } = analysis
  const cited = improvements.flatMap((point) => point.evidence.map((e) => e.turn))
  const changes = (t: PracticeAnalysis['turns'][number]) =>
    t.rewrite.trim() !== t.quote.trim() ||
    !!(t.alternative && t.alternative.rewrite.trim() !== t.quote.trim())
  return (
    cited.map((n) => turns.find((t) => t.turn === n && changes(t))).find(Boolean) ??
    turns.find(changes) ??
    turns[0]
  )
}
