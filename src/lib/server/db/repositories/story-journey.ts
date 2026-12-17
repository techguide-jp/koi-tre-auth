import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { changeJourney, initialJourney, type JourneyChange, type Journey } from '$lib/story-journey'
import { getDb } from '../client'
import { practices, storyJourneys, users } from '../schema'
import { readProgression } from './progression'
import type { CreditDb } from './credits'

export async function readJourney(db: CreditDb, uid: string): Promise<Journey> {
  const [row] = await db
    .select({
      partner: storyJourneys.partner,
      deferred: storyJourneys.deferred,
      revision: storyJourneys.revision
    })
    .from(storyJourneys)
    .where(eq(storyJourneys.uid, uid))
  return row ?? initialJourney()
}
export async function activeJourneys(db: CreditDb, uid: string) {
  const rows = await db
    .select({ practiceId: practices.id, adventure: practices.adventure })
    .from(practices)
    .where(
      and(
        eq(practices.uid, uid),
        isNull(practices.completedAt),
        sql`${practices.adventure}->>'journey' = 'true'`
      )
    )
    .orderBy(desc(practices.updatedAt))
  return rows.map(({ practiceId, adventure }) => ({
    practiceId,
    characterId: adventure!.characterId,
    episodeId: adventure!.episodeId,
    turns: adventure!.turns
  }))
}
export async function saveJourney(uid: string, revision: number, change: JourneyChange) {
  return getDb().transaction(async (tx) => {
    // 会話開始と同じロックを使い、別タブの古い選択で上書きしない。
    const [user] = await tx
      .select({ uid: users.firebaseUid })
      .from(users)
      .where(eq(users.firebaseUid, uid))
      .for('update')
    if (!user) return null
    const before = await readJourney(tx, uid)
    if (before.revision !== revision) return null
    const { clearedEpisodes } = await readProgression(tx, uid)
    const after = changeJourney(before, clearedEpisodes, change)
    if (!after) return null
    if (
      change.action === 'defer' &&
      (await activeJourneys(tx, uid)).some((a) => a.episodeId === change.episodeId)
    )
      return null
    await tx
      .insert(storyJourneys)
      .values({ uid, ...after })
      .onConflictDoUpdate({ target: storyJourneys.uid, set: after })
    return after
  })
}
