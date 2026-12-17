import {
  adventureAccess,
  characters,
  episodeById,
  type Adventure,
  type AdventureProgress
} from './adventure'
import { dailyEpisodes } from './adventure-life'
import { availableCredits, hasPaidPracticeAccess, practiceCreditCost } from './billing'
import { canChoose, journeyChapter, journeyEpisode } from './story-journey'
import { storyLetter } from './story-letters'

export function journeyOptions(progress: AdventureProgress, turns: 3 | 6, dailyId?: string) {
  const cleared = progress.progression?.clearedEpisodes ?? []
  const partner = progress.journey?.partner
  const billing = progress.billing
  return characters
    .map((person) => {
      const id = person.id
      const chapter = journeyChapter(id, cleared)
      const activeDaily = progress.activeJourneys?.find(
        (row) => row.characterId === id && row.episodeId.startsWith('daily-')
      )
      const episodeId =
        chapter === 13
          ? (dailyEpisodes.find((e) => e.id === (dailyId ?? activeDaily?.episodeId))?.id ??
            'daily-today')
          : journeyEpisode(id, cleared)
      const episode = episodeById(episodeId)!
      const selection: Adventure = { version: 1, journey: true, characterId: id, episodeId, turns }
      const current = progress.progression?.relationships.find((r) => r.characterId === id)
      const started = progress.activeJourneys?.find(
        (row) => row.characterId === id && row.episodeId === episodeId
      )
      const access = adventureAccess(
        selection,
        cleared,
        billing?.ownedCharacters ?? [],
        hasPaidPracticeAccess(billing),
        new Date(),
        progress.progression
      )
      const ending = progress.endings?.find((e) => e.characterId === id && e.selected)
      const needChoice = chapter >= 12 && !partner
      const deferred = !!progress.journey?.deferred.includes(episodeId)
      const letter = storyLetter(id, chapter)
      const affordable =
        !!billing?.adminPlay ||
        availableCredits(billing?.credits ?? [], id, !!episode.chapter) >= practiceCreditCost(turns)
      const met =
        chapter > 1 ||
        !!started ||
        !!current?.affinity ||
        progress.memories.some((m) => m.characterId === id)
      return {
        person,
        chapter,
        episode,
        selection,
        current,
        started,
        access,
        ending,
        needChoice,
        deferred,
        letter,
        affordable,
        met,
        eligible: canChoose(id, cleared),
        invited:
          !!letter &&
          !started &&
          !needChoice &&
          !deferred &&
          access === 'available' &&
          (!partner || partner === id)
      }
    })
    .sort(
      (a, b) =>
        Number(b.invited) - Number(a.invited) ||
        Number(b.met) - Number(a.met) ||
        b.chapter - a.chapter
    )
}
