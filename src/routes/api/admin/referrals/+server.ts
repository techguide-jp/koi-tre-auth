import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireKnowledgeAdmin } from '$lib/server/knowledge-admin-auth'
import { privateJson } from '$lib/server/practice-request'
import { listReferrals, createReferral } from '$lib/server/db/repositories/referrals'
import { maintainReferrals } from '$lib/server/referral-service'
import { referralStatuses } from '$lib/referral'
import {
  referralsEnabled,
  referralInput,
  referralOperation,
  referralPeriod,
  readReferralBody,
  requireReferralOrigin
} from '$lib/server/referral-request'

export const GET: RequestHandler = async ({ request, url }) => {
  await requireKnowledgeAdmin(request)
  const days = referralPeriod(url.searchParams.get('days'))
  const query = (url.searchParams.get('q') ?? '').trim(),
    status = url.searchParams.get('status') ?? 'all'
  if (
    query.length > 100 ||
    Array.from(query).some((c) => c.charCodeAt(0) < 32) ||
    (status !== 'all' && !referralStatuses.includes(status as (typeof referralStatuses)[number]))
  )
    throw error(400, '検索条件を確認してください。')
  return referralOperation(async () => {
    await maintainReferrals()
    return privateJson({
      enabled: referralsEnabled(),
      ...(await listReferrals(days, query, status))
    })
  })
}
export const POST: RequestHandler = async (event) => {
  requireReferralOrigin(event)
  const actor = await requireKnowledgeAdmin(event.request)
  const input = referralInput({ ...(await readReferralBody(event.request)), status: 'draft' })
  return referralOperation(async () => privateJson(await createReferral(input, actor.uid), 201))
}
