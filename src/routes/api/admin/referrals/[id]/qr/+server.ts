import { error } from '@sveltejs/kit'
import QRCode from 'qrcode'
import type { RequestHandler } from './$types'
import { referralUrl } from '$lib/referral'
import { requireKnowledgeAdmin } from '$lib/server/knowledge-admin-auth'
import { getReferral } from '$lib/server/db/repositories/referrals'
import { referralOperation, validReferralId } from '$lib/server/referral-request'
export const GET: RequestHandler = async ({ request, params }) => {
  await requireKnowledgeAdmin(request)
  if (!validReferralId(params.id)) throw error(404, '紹介元が見つかりません。')
  return referralOperation(async () => {
    const partner = await getReferral(params.id)
    const data = await QRCode.toBuffer(referralUrl(partner.code), {
      width: 768,
      margin: 4,
      errorCorrectionLevel: 'M'
    })
    return new Response(new Uint8Array(data), {
      headers: {
        'content-type': 'image/png',
        'content-disposition': 'attachment; filename="koi-tre-referral-qr.png"',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }
    })
  })
}
