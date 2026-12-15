import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import {
  endPartnerSession,
  partnerSessionSeconds,
  readPartnerPortal
} from '$lib/server/db/repositories/referral-accounts'
import {
  confirmPartnerCode,
  confirmPartnerGoogle,
  partnerIdentity,
  sendPartnerCode
} from '$lib/server/referral-auth'
import { privateJson } from '$lib/server/practice-request'
import {
  readReferralBody,
  referralOperation,
  requireReferralOrigin,
  requireReferralPortal
} from '$lib/server/referral-request'

const cookie = 'koi_referral_partner',
  path = '/api/referrals/partner'
export const POST: RequestHandler = async (event) => {
  requireReferralOrigin(event)
  requireReferralPortal()
  const identity = partnerIdentity(await readReferralBody(event.request))
  return referralOperation(async () =>
    privateJson(await sendPartnerCode(identity, event.getClientAddress()))
  )
}
export const PUT: RequestHandler = async (event) => {
  requireReferralOrigin(event)
  requireReferralPortal()
  const body = await readReferralBody(event.request)
  return referralOperation(async () => {
    const token =
      body.method === 'google'
        ? await confirmPartnerGoogle(event.request, body)
        : await confirmPartnerCode(body)
    event.cookies.set(cookie, token, {
      path,
      httpOnly: true,
      secure: event.url.protocol === 'https:',
      sameSite: 'strict',
      maxAge: partnerSessionSeconds
    })
    return privateJson({ ok: true })
  })
}
export const GET: RequestHandler = async ({ cookies, url }) => {
  requireReferralPortal()
  const token = cookies.get(cookie)
  if (!token || !/^[a-f0-9]{64}$/.test(token))
    throw error(401, '紹介元としてログインしてください。')
  const page = Number(url.searchParams.get('page') ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000)
    throw error(400, 'ページ番号を確認してください。')
  return referralOperation(async () => privateJson(await readPartnerPortal(token, page)))
}
export const DELETE: RequestHandler = async (event) => {
  requireReferralOrigin(event)
  const token = event.cookies.get(cookie)
  return referralOperation(async () => {
    if (token) await endPartnerSession(token)
    event.cookies.delete(cookie, { path })
    return privateJson({ ok: true })
  })
}
