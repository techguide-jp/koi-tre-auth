import { error } from '@sveltejs/kit'
import type { PageServerLoad } from './$types'
import { validReferralCode } from '$lib/referral'
import { getPublicReferral } from '$lib/server/db/repositories/referrals'
import { registrationState } from '$lib/server/db/repositories/referral-accounts'
import {
  referralsEnabled,
  referralOperation,
  referralPortalEnabled
} from '$lib/server/referral-request'
export const load: PageServerLoad = async ({ params, setHeaders }) => {
  setHeaders({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex, follow' })
  if (!referralsEnabled() || !validReferralCode(params.code))
    throw error(
      404,
      'この紹介リンクは現在利用できません。無料体験はトップページからご利用いただけます。'
    )
  return referralOperation(async () => {
    const partner = await getPublicReferral(params.code)
    if (!partner)
      throw error(
        404,
        'この紹介リンクは現在利用できません。無料体験はトップページからご利用いただけます。'
      )
    const offer = referralPortalEnabled() && (await registrationState(partner.id)).registered
    return { partner, ...(offer ? { offer: true } : {}) }
  })
}
