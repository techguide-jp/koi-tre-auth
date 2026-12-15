import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireKnowledgeAdmin } from '$lib/server/knowledge-admin-auth'
import { privateJson } from '$lib/server/practice-request'
import { getReferral, referralReport, updateReferral } from '$lib/server/db/repositories/referrals'
import { registrationState } from '$lib/server/db/repositories/referral-accounts'
import { referralPartnerAudits } from '$lib/server/db/schema'
import { getDb } from '$lib/server/db/client'
import { desc, eq } from 'drizzle-orm'
import {
  referralsEnabled,
  referralPortalEnabled,
  referralInput,
  referralOperation,
  referralPeriod,
  readReferralBody,
  requireReferralOrigin,
  validReferralId
} from '$lib/server/referral-request'
export const GET: RequestHandler = async ({ request, params, url }) => {
  await requireKnowledgeAdmin(request)
  if (!validReferralId(params.id)) throw error(404, '紹介元が見つかりません。')
  const days = referralPeriod(url.searchParams.get('days'))
  return referralOperation(async () => {
    const partner = await getReferral(params.id)
    const { report } = await referralReport(days, params.id)
    const audits = await getDb()
      .select({
        action: referralPartnerAudits.action,
        revision: referralPartnerAudits.revision,
        createdAt: referralPartnerAudits.createdAt
      })
      .from(referralPartnerAudits)
      .where(eq(referralPartnerAudits.partnerId, params.id))
      .orderBy(desc(referralPartnerAudits.createdAt))
      .limit(20)
    const registration = referralPortalEnabled() ? await registrationState(partner.id) : null
    return privateJson({ enabled: referralsEnabled(), partner, report, audits, registration })
  })
}
export const PUT: RequestHandler = async (event) => {
  requireReferralOrigin(event)
  const actor = await requireKnowledgeAdmin(event.request)
  if (!validReferralId(event.params.id)) throw error(404, '紹介元が見つかりません。')
  const body = await readReferralBody(event.request),
    input = referralInput(body)
  if (!Number.isInteger(body.revision) || Number(body.revision) < 1)
    throw error(400, '再読み込みしてから保存してください。')
  return referralOperation(async () =>
    privateJson(await updateReferral(event.params.id, input, Number(body.revision), actor.uid))
  )
}
