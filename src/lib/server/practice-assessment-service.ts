import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { error } from '@sveltejs/kit'
import { resolveScene } from '$lib/practice'
import { getDb } from './db/client'
import { practiceEvaluations, users } from './db/schema'
import { getPractice } from './db/repositories/practices'
import {
  clearEligibleStages,
  saveInitialEnding,
  settleEvaluation,
  settleProgression
} from './db/repositories/progression'
import { assessPractice } from './jev-practice'
import { practiceCoaching } from './practice-coaching'
import { getSavedPracticePolicy } from './db/repositories/knowledge'
import { makeKnowledgeContext, restoreKnowledgeContext } from './knowledge-content'

export async function reassessPractice(uid: string, id: string) {
  const session = await getPractice(uid, id)
  if (!session) throw error(404, '練習が見つかりません。')
  if (session.adventure?.trial) throw error(409, '体験の評価は保存済みです。')
  if (!session.completedAt || !session.adventure)
    throw error(409, '会話を最後まで終えると評価できます。')
  const now = new Date(),
    token = randomUUID()
  const reservation = await getDb().transaction(async (tx) => {
    await tx.select().from(users).where(eq(users.firebaseUid, uid)).for('update')
    await settleProgression(tx, uid, now)
    const evaluation = await tx.query.practiceEvaluations.findFirst({
      where: eq(practiceEvaluations.practiceId, id)
    })
    if (evaluation?.settledAt) return 'complete'
    if (evaluation?.pendingUntil && evaluation.pendingUntil > now) return 'pending'
    if (evaluation?.retryAfter && evaluation.retryAfter > now)
      throw error(429, '少し待ってから再評価してください。利用枠は消費しません。')
    await tx
      .update(practiceEvaluations)
      .set({
        pendingToken: token,
        pendingUntil: new Date(now.getTime() + 75_000),
        retryAfter: new Date(now.getTime() + 30_000)
      })
      .where(and(eq(practiceEvaluations.practiceId, id), eq(practiceEvaluations.uid, uid)))
    return 'ready'
  })
  if (reservation !== 'ready')
    return { session: await getPractice(uid, id), pending: reservation === 'pending' }
  const scene = resolveScene(session.sceneId, session.customScene, session.adventure)!
  const transcript = [
    { role: 'assistant', content: scene.opener },
    ...session.turns.flatMap((turn, index) => [
      { role: 'user', content: turn.userText, turn: index + 1 },
      { role: 'assistant', content: turn.assistantText }
    ])
  ]
  const savedPolicy = await getSavedPracticePolicy(uid, id)
  const coaching = practiceCoaching(scene, savedPolicy?.trace?.profile)
  const policy = savedPolicy
    ? savedPolicy.trace
      ? restoreKnowledgeContext(savedPolicy.release, savedPolicy.trace)
      : makeKnowledgeContext(
          savedPolicy.release,
          coaching.id,
          `${scene.title} ${scene.goal} ${session.turns.at(-1)?.userText ?? ''}`
        )
    : null
  const measured = policy
    ? await assessPractice(scene, transcript, AbortSignal.timeout(8_000), coaching, policy)
    : await assessPractice(scene, transcript, AbortSignal.timeout(8_000), coaching)
  await getDb().transaction(async (tx) => {
    await tx.select().from(users).where(eq(users.firebaseUid, uid)).for('update')
    const evaluation = await tx.query.practiceEvaluations.findFirst({
      where: eq(practiceEvaluations.practiceId, id)
    })
    // 期限切れ後の古い採点が、後から始めた採点を上書きしない。
    if (evaluation?.pendingToken !== token) return
    if (measured) {
      await settleEvaluation(tx, uid, id, {
        ...measured,
        ...(policy ? { policy: policy.trace } : {}),
        rubric: { version: 3, profile: coaching.id }
      })
      await clearEligibleStages(tx, uid)
      if (session.storyEnding && session.adventure?.journey)
        await saveInitialEnding(tx, uid, id, session.adventure)
    }
    await tx
      .update(practiceEvaluations)
      .set({ pendingToken: null, pendingUntil: null })
      .where(
        and(eq(practiceEvaluations.practiceId, id), eq(practiceEvaluations.pendingToken, token))
      )
  })
  if (!measured)
    throw error(
      502,
      '評価を取得できませんでした。会話と利用枠はそのままです。少し待って再評価できます。'
    )
  return { session: await getPractice(uid, id), pending: false }
}
