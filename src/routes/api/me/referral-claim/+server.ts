import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { validReferralCode } from '$lib/referral'
import { requireFirebaseUser } from '$lib/server/request-auth'
import { isKnowledgeAdmin } from '$lib/server/knowledge-admin-auth'
import {
  readReferralBody,
  referralName,
  referralOperation,
  requireReferralOrigin,
  requireReferralPortal
} from '$lib/server/referral-request'
import { getDb } from '$lib/server/db/client'
import { claimReferralPlus, referralClaimStatus } from '$lib/server/db/repositories/referral-claims'
import { privateJson } from '$lib/server/practice-request'

export const GET: RequestHandler = async ({ request }) => {
  const actor = await requireFirebaseUser(request)
  requireReferralPortal()
  if (isKnowledgeAdmin(actor.uid, actor))
    return privateJson({ blocked: '管理者は紹介特典の対象外です。' })
  return referralOperation(async () => {
    const status = await referralClaimStatus(getDb(), actor.uid)
    return privateJson({ expiresAt: status.expiresAt ?? null, blocked: status.blocked })
  })
}

export const POST: RequestHandler = async (event) => {
  requireReferralOrigin(event)
  const actor = await requireFirebaseUser(event.request)
  requireReferralPortal()
  if (isKnowledgeAdmin(actor.uid, actor)) throw error(403, '管理者は紹介特典の対象外です。')
  const { code, publicName, nickname, consent } = await readReferralBody(event.request)
  if (!validReferralCode(code)) throw error(400, '紹介リンクを確認してください。')
  if (consent !== true) throw error(400, '紹介元に共有する情報を確認し、同意してください。')
  const name = referralName(nickname, 30),
    source = referralName(publicName)
  if (name.includes('@') || /\d{10}/.test(name.replace(/[\s-]/g, '')))
    throw error(400, 'ニックネームに連絡先は使えません。')
  return referralOperation(async () =>
    privateJson(await claimReferralPlus(actor.uid, code, source, name))
  )
}
