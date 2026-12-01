import { adminPracticeAccess, practiceForActor } from '$lib/server/practice-access'
import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { readAnalyticsContext } from '$lib/analytics-context'
import { MAX_MESSAGE_LENGTH, MAX_PRACTICE_TURNS } from '$lib/practice'
import { requireFirebaseUser } from '$lib/server/request-auth'
import { submitPracticeMessage } from '$lib/server/practice-service'
import { isKnowledgeAdmin } from '$lib/server/knowledge-admin-auth'
import { measureReferralPractice } from '$lib/server/referral-service'
import { referralPracticeDecision } from '$lib/server/referral-request'
import {
  privateJson,
  readPracticeBody,
  requirePracticeAvailable,
  validId
} from '$lib/server/practice-request'

export const POST: RequestHandler = async ({ request, params }) => {
  const actor = await requireFirebaseUser(request)
  requirePracticeAvailable()
  const body = await readPracticeBody(request)
  if (
    !validId(params.id) ||
    !validId(body.requestId) ||
    typeof body.text !== 'string' ||
    !body.text.trim() ||
    body.text.length > MAX_MESSAGE_LENGTH ||
    !Number.isInteger(body.expectedTurn) ||
    Number(body.expectedTurn) < 0 ||
    Number(body.expectedTurn) >= MAX_PRACTICE_TURNS
  )
    throw error(400, '1〜1000文字で返答を入力してください。')
  const referral = await referralPracticeDecision(request, actor)
  const result = await submitPracticeMessage(
    {
      uid: actor.uid,
      adminPlay: adminPracticeAccess(actor),
      id: params.id,
      requestId: body.requestId,
      text: body.text.trim(),
      expectedTurn: Number(body.expectedTurn),
      closeReferral: referral === 'close'
    },
    // ブラウザーからIDを直接渡されても、既存の管理者判定で運営者の練習を除外する。
    isKnowledgeAdmin(actor.uid, actor) ? null : readAnalyticsContext(body.analyticsContext)
  )
  if (referral === 'record' && !result.pending) await measureReferralPractice(params.id, 'practice')
  return privateJson(practiceForActor(result.session, actor), result.pending ? 202 : 200)
}
