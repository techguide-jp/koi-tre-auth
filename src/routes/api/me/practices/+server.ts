import { adminPracticeAccess, practiceForActor } from '$lib/server/practice-access'
import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { findScene, normalizeCustomScene } from '$lib/practice'
import { episodeById, normalizeAdventure } from '$lib/adventure'
import { availableCredits, practiceCreditCost } from '$lib/billing'
import { getBillingOverview } from '$lib/server/db/repositories/credits'
import { requireFirebaseUser } from '$lib/server/request-auth'
import {
  createPractice,
  getPractice,
  getPracticeOverview
} from '$lib/server/db/repositories/practices'
import { findUserByFirebaseUid, upsertUser } from '$lib/server/db/repositories/users'
import { currentReferral } from '$lib/server/referral-service'
import {
  privateJson,
  readPracticeBody,
  requirePracticeAvailable,
  validId
} from '$lib/server/practice-request'

export const GET: RequestHandler = async ({ request }) => {
  const actor = await requireFirebaseUser(request)
  return privateJson(await getPracticeOverview(actor.uid, new Date(), adminPracticeAccess(actor)))
}

export const POST: RequestHandler = async (event) => {
  const { request } = event
  const actor = await requireFirebaseUser(request)
  requirePracticeAvailable()
  const body = await readPracticeBody(request)
  const scene = findScene(body.sceneId)
  const customScene = body.sceneId === 'custom' ? normalizeCustomScene(body.customScene) : null
  const adventure = body.sceneId === 'adventure' ? normalizeAdventure(body.adventure) : null
  if ((!scene && !customScene && !adventure) || !validId(body.id))
    throw error(400, '練習する場面と入力内容を確認してください。')
  if (!(await findUserByFirebaseUid(actor.uid))) {
    await upsertUser({
      firebaseUid: actor.uid,
      email: actor.email ?? null,
      displayName: actor.name ?? null,
      photoUrl: actor.picture ?? null
    })
  }
  const adminPlay = adminPracticeAccess(actor)
  if (!adminPlay && !(await getPractice(actor.uid, body.id))) {
    const billing = await getBillingOverview(actor.uid)
    const remaining = availableCredits(
      billing.credits,
      adventure?.characterId,
      !!adventure && !!episodeById(adventure.episodeId)?.chapter
    )
    // 他の人物の専用枠や、6往復に足りない1枠だけでは開始しない。
    if (remaining < practiceCreditCost(adventure?.turns ?? 3))
      throw error(
        429,
        'この練習に使える枠が足りません。3往復は1枠、6往復は2枠です。途中の練習は再開できます。'
      )
  }
  const created = await createPractice(
    actor.uid,
    body.id,
    adventure ? 'adventure' : customScene ? 'custom' : scene!.id,
    customScene,
    adventure,
    undefined,
    adminPlay,
    await currentReferral(event)
  )
  if (created === 'changed')
    throw error(409, '物語の進行が変わりました。ホームを更新して、続きからお楽しみください。')
  if (created === 'locked') throw error(403, '前のエピソードの合格点を満たすと、この話が開きます。')
  if (created === 'affinity')
    throw error(403, 'この話の必要好感度に届いていません。解放済みの場面で会話を重ねましょう。')
  if (created === 'purchase')
    throw error(403, 'Plusに加入するか、この人物のルートパックを購入すると、本編を続けられます。')
  if (created === 'plus') throw error(403, '本編クリア後の交流・イベントはPlusの対象です。')
  if (created === 'unpublished') throw error(403, 'このイベントは公開前です。')
  if (!created) throw error(409, '別の練習として開始してください。')
  return privateJson(practiceForActor(await getPractice(actor.uid, body.id), actor))
}
