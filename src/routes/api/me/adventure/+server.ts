import { adminPracticeAccess } from '$lib/server/practice-access'
import type { RequestHandler } from './$types'
import { requireFirebaseUser } from '$lib/server/request-auth'
import { getAdventureProgress } from '$lib/server/db/repositories/adventures'
import { error } from '@sveltejs/kit'
import { characterById } from '$lib/adventure'
import { saveJourney } from '$lib/server/db/repositories/story-journey'
import {
  privateJson,
  readPracticeBody,
  requirePracticeAvailable
} from '$lib/server/practice-request'
export const GET: RequestHandler = async ({ request }) => {
  const actor = await requireFirebaseUser(request)
  return privateJson(await getAdventureProgress(actor.uid, adminPracticeAccess(actor)))
}

export const POST: RequestHandler = async ({ request }) => {
  const actor = await requireFirebaseUser(request)
  requirePracticeAvailable()
  const { action, characterId, episodeId, revision } = await readPracticeBody(request)
  const id = characterById(characterId)?.id
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
    throw error(400, '選択内容を確認してください。')
  const change =
    action === 'reconsider'
      ? ({ action } as const)
      : action === 'choose' && id
        ? ({ action, characterId: id } as const)
        : (action === 'restore' || action === 'defer') && id && typeof episodeId === 'string'
          ? ({ action, characterId: id, episodeId } as const)
          : null
  if (!change) throw error(400, '相手と物語を確認してください。')
  const saved = await saveJourney(actor.uid, revision, change)
  if (!saved) throw error(409, '物語の進行が変わりました。最新の状態を読み込んでください。')
  return privateJson(saved)
}
