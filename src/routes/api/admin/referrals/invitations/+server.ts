import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireKnowledgeAdmin } from '$lib/server/knowledge-admin-auth'
import { privateJson } from '$lib/server/practice-request'
import { issueInvitation } from '$lib/server/db/repositories/referral-accounts'
import {
  readReferralBody,
  referralName,
  referralOperation,
  requireReferralOrigin,
  requireReferralPortal,
  validReferralId
} from '$lib/server/referral-request'

export const POST: RequestHandler = async (event) => {
  requireReferralOrigin(event)
  const actor = await requireKnowledgeAdmin(event.request)
  requireReferralPortal()
  const body = await readReferralBody(event.request)
  if (body.id !== undefined && !validReferralId(body.id))
    throw error(400, '紹介元を指定してください。')
  const target = body.id ? { id: body.id } : { name: referralName(body.name) }
  return referralOperation(async () => {
    const { partnerId, token, expiresAt } = await issueInvitation(target, actor.uid)
    const origin =
      process.env.VERCEL_ENV === 'production' ? 'https://app.koi-tre.com' : event.url.origin
    return privateJson({ partnerId, url: origin + '/partner/register#' + token, expiresAt }, 201)
  })
}
