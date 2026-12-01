import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { validReferralCode } from '$lib/referral'
import { acceptReferral } from '$lib/server/referral-service'
import {
  readReferralBody,
  referralOperation,
  requireReferralOrigin,
  validReferralId
} from '$lib/server/referral-request'
import { privateJson } from '$lib/server/practice-request'
export const POST: RequestHandler = async (event) => {
  requireReferralOrigin(event)
  const body = await readReferralBody(event.request)
  if (!validReferralCode(body.code) || !validReferralId(body.requestId))
    throw error(400, '紹介リンクを確認してください。')
  return referralOperation(async () =>
    privateJson(await acceptReferral(event, body.code as string, body.requestId as string))
  )
}
