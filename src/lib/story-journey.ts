import { dailyEpisodes } from './adventure-life'
import { characters, episodes, type CharacterId } from './adventure-catalog'
import type { Adventure } from './adventure'

export type Journey = {
  partner: CharacterId | null
  deferred: string[]
  revision: number
}
export const initialJourney = (): Journey => ({ partner: null, deferred: [], revision: 0 })
export type JourneyChange =
  | { action: 'choose'; characterId: CharacterId }
  | { action: 'reconsider' }
  | { action: 'defer' | 'restore'; characterId: CharacterId; episodeId: string }

export function journeyChapter(id: CharacterId, cleared: string[]) {
  return (
    episodes.find((e) => e.characterId === id && e.chapter && !cleared.includes(`${id}:${e.id}`))
      ?.chapter ?? 13
  )
}
export function canChoose(id: CharacterId, cleared: string[]) {
  return (
    journeyChapter(id, cleared) > 3 &&
    characters.some((c) => c.id !== id && journeyChapter(c.id, cleared) > 1)
  )
}

export function journeyEpisode(id: CharacterId, cleared: string[]) {
  const chapter = journeyChapter(id, cleared)
  return chapter === 13 ? 'daily-today' : `${id}-${chapter}`
}
export function acceptsJourney(state: Journey, cleared: string[], adventure: Adventure) {
  const { characterId, episodeId } = adventure
  if (adventure.revisit || adventure.trial) return false
  if (journeyChapter(characterId, cleared) === 13)
    return state.partner === characterId && dailyEpisodes.some((e) => e.id === episodeId)
  if (journeyEpisode(characterId, cleared) !== episodeId) return false
  if (state.partner && state.partner !== characterId) return false
  if (!state.partner && journeyChapter(characterId, cleared) >= 12) return false
  return !state.deferred.includes(episodeId)
}

export function changeJourney(
  state: Journey,
  cleared: string[],
  change: JourneyChange
): Journey | null {
  const updated = { ...state, revision: state.revision + 1 }
  if (change.action === 'reconsider') return state.partner ? { ...updated, partner: null } : null
  const id = change.characterId
  if (change.action === 'choose') {
    if (state.partner || !canChoose(id, cleared)) return null
    return { ...updated, partner: id }
  }
  const { episodeId } = change
  const chapter = journeyChapter(id, cleared)
  if (
    (state.partner && state.partner !== id) ||
    chapter < 2 ||
    chapter > 12 ||
    (chapter === 12 && !state.partner) ||
    episodeId !== journeyEpisode(id, cleared)
  )
    return null
  const deferred = state.deferred.filter((key) => key !== episodeId)
  if (change.action === 'restore')
    return deferred.length !== state.deferred.length ? { ...updated, deferred } : null
  if (state.deferred.includes(episodeId)) return null
  return { ...updated, deferred: [...deferred, episodeId] }
}
