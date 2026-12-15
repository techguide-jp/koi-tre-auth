import { PLUS_PRICE } from './billing'

export const referralStatuses = ['draft', 'active', 'paused'] as const
export type ReferralStatus = (typeof referralStatuses)[number]
export const referralStatusLabels: Record<ReferralStatus, string> = {
  draft: '下書き',
  active: '公開中',
  paused: '停止中'
}
export const referralMetrics = [
  'page_view',
  'visit',
  'trial_opened',
  'trial_completed',
  'practice_started',
  'practice_completed'
] as const
export type ReferralMetric = (typeof referralMetrics)[number]
export const referralMetricLabels: Record<ReferralMetric, string> = {
  page_view: '紹介ページ表示',
  visit: '紹介記録',
  trial_opened: '体験を開いた件数',
  trial_completed: '1往復体験の完了',
  practice_started: '通常練習の開始',
  practice_completed: '通常練習の完了'
}
export const referralDays = 30
export const validReferralCode = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{24}$/.test(v)
export type ReferralCounts = Record<ReferralMetric, number>
export const emptyReferralCounts = (): ReferralCounts =>
  Object.fromEntries(referralMetrics.map((k) => [k, 0])) as ReferralCounts
export interface ReferralInput {
  name: string
  publicName: string
  message: string
  memo: string
  status: ReferralStatus
}
export interface ReferralPartner extends ReferralInput {
  id: string
  code: string
  revision: number
  createdAt: string
  updatedAt: string
}
export interface ReferralReport {
  days: 7 | 30
  from: string
  until: string
  generatedAt: string
  totals: ReferralCounts
  daily: { date: string; counts: ReferralCounts }[]
}
export interface ReferralInvitation {
  partnerId: string
  url: string
  expiresAt: string
}
export interface ReferralPortal {
  loginMethod: 'google' | 'email'
  publicName: string
  url: string
  recipients: { nickname: string; receivedOn: string; status: string }[]
  more: boolean
}
export interface ReferralList {
  portalEnabled?: boolean
  enabled: boolean
  partners: (ReferralPartner & { counts: ReferralCounts })[]
  report: ReferralReport
  truncated: boolean
}
export function referralUrl(code: string) {
  return 'https://app.koi-tre.com/r/' + code
}
export const referralTitle = '会う日の前に、会話の予行練習。'
export const referralDescription =
  'コイトレなら、登録なしでAIとの会話を1往復、無料で試せます。返事のあとに、会話を続けるヒントが届きます。'
export const referralCta = '無料で会話を体験する'
export function referralText(partner: Pick<ReferralPartner, 'publicName' | 'code'>, offer = false) {
  return [
    partner.publicName + 'からのご案内です。',
    offer
      ? '新規・既存の無料会員は、Plusが1か月無料（' +
        PLUS_PRICE +
        '円相当）。1アカウント1回限りです。'
      : referralTitle,
    referralDescription,
    referralUrl(partner.code)
  ].join('\n')
}
export function referralCsv(report: ReferralReport, name: string) {
  const cell = (s: string) =>
    '"' + (/^[\s]*[=+\-@\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  const rows = [
    ['紹介元', '日付', ...referralMetrics.map((k) => referralMetricLabels[k])],
    ...report.daily.map((row) => [
      name,
      row.date,
      ...referralMetrics.map((k) => String(row.counts[k]))
    ])
  ]
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
