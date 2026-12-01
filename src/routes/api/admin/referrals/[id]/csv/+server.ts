import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { referralCsv } from '$lib/referral'
import { requireKnowledgeAdmin } from '$lib/server/knowledge-admin-auth'
import { getReferral, referralReport } from '$lib/server/db/repositories/referrals'
import { referralOperation, referralPeriod, validReferralId } from '$lib/server/referral-request'
export const GET: RequestHandler = async ({ request, params, url }) => {
  await requireKnowledgeAdmin(request)
  if (!validReferralId(params.id)) throw error(404, '紹介元が見つかりません。')
  const days = referralPeriod(url.searchParams.get('days'))
  return referralOperation(async () => {
    const partner = await getReferral(params.id),
      { report } = await referralReport(days, params.id)
    return new Response(referralCsv(report, partner.name), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="koi-tre-referral-report.csv"',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }
    })
  })
}
