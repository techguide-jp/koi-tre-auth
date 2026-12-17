import { describe, it, expect } from 'vitest'
import {
  characters,
  emptyAdventureProgress,
  normalizeAdventure,
  resolveAdventure,
  type Adventure
} from './adventure'
import { guestAdventure } from './guest-practice'
import {
  acceptsJourney,
  initialJourney,
  journeyChapter,
  changeJourney,
  canChoose
} from './story-journey'
import { storyLetter } from './story-letters'
import { journeyOptions } from './journey-options'
import { suggestedTurn } from './reply-comparison'
import { exampleFeedback } from './server/fixtures/practice-analysis'
import { conversationLead } from './server/conversation-lead'

const cleared = (n: number) => [
  'aoi:aoi-1',
  ...Array.from({ length: n }, (_, i) => 'yu:yu-' + (i + 1))
]
const scene: Adventure = {
  version: 1,
  journey: true,
  characterId: 'yu',
  episodeId: 'yu-2',
  turns: 3
}
describe('出会いから二人の物語へ', () => {
  it('お誘いは6人の第2〜12話のみにあり、会話にも同じ内容を渡す', () => {
    for (const c of characters) {
      expect(storyLetter(c.id, 1)).toBeUndefined()
      for (let chapter = 2; chapter <= 12; chapter++) {
        const letter = storyLetter(c.id, chapter)
        expect(letter).toBeTruthy()
        const adventure = { ...scene, characterId: c.id, episodeId: c.id + '-' + chapter }
        expect(resolveAdventure(adventure)?.situation).toContain(letter)
        expect(resolveAdventure({ ...adventure, journey: undefined })?.situation).not.toContain(
          letter
        )
      }
    }
    expect(guestAdventure({ ...scene, episodeId: 'yu-1' })).toBeNull()
    expect(normalizeAdventure({ ...scene, journey: 'true' })).not.toHaveProperty('journey')
  })
  it('見送りを撤回でき、違う話数や他の相手の誘いに影響しない', () => {
    const change = { action: 'defer' as const, characterId: 'yu' as const, episodeId: 'yu-2' }
    const state = changeJourney(initialJourney(), cleared(1), change)!
    expect(acceptsJourney(state, cleared(1), scene)).toBe(false)
    expect(changeJourney(state, cleared(1), { ...change, action: 'restore' })?.deferred).toEqual([])
    expect(changeJourney(state, cleared(2), change)).toBeNull()
    expect(acceptsJourney(state, cleared(2), { ...scene, episodeId: 'yu-3' })).toBe(true)
    expect(
      acceptsJourney(state, cleared(1), { ...scene, characterId: 'aoi', episodeId: 'aoi-2' })
    ).toBe(true)
  })
  it('選択を急がせず、最後の話は選んだ相手とだけ進める', () => {
    expect(canChoose('yu', cleared(3).slice(1))).toBe(false)
    expect(canChoose('yu', cleared(2))).toBe(false)
    const state = changeJourney(initialJourney(), cleared(3), {
      action: 'choose',
      characterId: 'yu'
    })!
    const confession = { ...scene, episodeId: 'yu-12' }
    expect(acceptsJourney(initialJourney(), cleared(11), confession)).toBe(false)
    expect(acceptsJourney(state, cleared(11), confession)).toBe(true)
    expect(
      acceptsJourney(state, cleared(11), { ...scene, characterId: 'aoi', episodeId: 'aoi-2' })
    ).toBe(false)
    expect(journeyChapter('yu', cleared(12))).toBe(13)
    expect(acceptsJourney(state, cleared(12), { ...scene, episodeId: 'daily-today' })).toBe(true)
    expect(changeJourney(state, cleared(12), { action: 'reconsider' })?.partner).toBeNull()
  })
  it('未合格、好感度不足、有料話、成立と保留を区別する', () => {
    const progress = emptyAdventureProgress()
    progress.completedEpisodes = ['yu:yu-1']
    const yu = () => journeyOptions(progress, 3).find((o) => o.person.id === 'yu')!
    expect(yu().chapter).toBe(1)
    progress.progression = {
      version: 1,
      clearedEpisodes: cleared(1),
      relationships: [],
      achievements: []
    }
    expect(yu().access).toBe('affinity')
    progress.progression.relationships = [
      { characterId: 'yu', affinity: 99, earned: 99, strain: 0, label: '大切な相手' }
    ]
    expect(yu().invited).toBe(true)
    progress.progression.clearedEpisodes = cleared(3)
    expect(yu().access).toBe('purchase')
    expect(yu().invited).toBe(false)
    progress.progression.clearedEpisodes = cleared(12)
    progress.endings = [
      { practiceId: 'a', characterId: 'yu', kind: 'lovers', selected: false },
      { practiceId: 'b', characterId: 'yu', kind: 'slow', selected: true }
    ]
    expect(yu().ending?.kind).toBe('slow')
    expect(yu().access).toBe('plus')
  })
})
it('改善の根拠を優先し、同文のみならそのままの言葉を返す', () => {
  const analysis = structuredClone(exampleFeedback.analysis!)
  expect(suggestedTurn(analysis)?.turn).toBe(3)
  for (const row of analysis.turns) row.rewrite = row.quote
  expect(suggestedTurn(analysis)?.turn).toBe(1)
  analysis.turns[1].alternative = { purpose: '別案', rewrite: '試す', reason: '理由' }
  expect(suggestedTurn(analysis)?.turn).toBe(2)
  expect(suggestedTurn()).toBeUndefined()
})
it('人物別に短答・問い返し・連続質問・静かな時間を扱う', () => {
  const lead = (id: 'yu' | 'sota', text: string, assistantText = '落ち着きますね。') =>
    conversationLead(id, 'first_meeting', [{ userText: 'はい', assistantText }], text, false)
  expect(lead('sota', 'そうですね')).toContain('具体的な話')
  expect(lead('yu', 'どんな映画が好きですか？')).toContain('まず答える')
  expect(lead('yu', 'はい', '好きですか？')).toContain('質問を重ねず')
  expect(lead('sota', '今日はここまでにします')).toContain('問いを追加しない')
  expect(lead('yu', 'はい')).not.toEqual(lead('sota', 'はい'))
  expect(conversationLead('yu', 'first_meeting', [], 'はい', true)).toBeUndefined()
  expect(conversationLead('yu', 'silence', [], '…', false)).toBeUndefined()
  expect(conversationLead('yu', 'boundary', [], '帰ります', false)).toBeUndefined()
})
