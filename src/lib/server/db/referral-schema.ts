import { pgTable, varchar, timestamp, integer, index, primaryKey, check } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import type { ReferralMetric, ReferralStatus } from '$lib/referral'
const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })
export const referralPartners = pgTable(
  'referral_partners',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    code: varchar('code', { length: 24 }).notNull().unique(),
    name: varchar('name', { length: 100 }).notNull(),
    publicName: varchar('public_name', { length: 100 }).notNull(),
    message: varchar('message', { length: 400 }).notNull().default(''),
    memo: varchar('memo', { length: 1000 }).notNull().default(''),
    status: varchar('status', { length: 16 }).$type<ReferralStatus>().notNull().default('draft'),
    revision: integer('revision').notNull().default(1),
    createdBy: varchar('created_by', { length: 255 }).notNull(),
    updatedBy: varchar('updated_by', { length: 255 }).notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow()
  },
  (t) => [check('referral_partners_status_check', sql`${t.status} in ('draft','active','paused')`)]
)
export const referralPartnerAudits = pgTable(
  'referral_partner_audits',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    partnerId: varchar('partner_id', { length: 36 })
      .notNull()
      .references(() => referralPartners.id),
    action: varchar('action', { length: 24 }).notNull(),
    actor: varchar('actor', { length: 255 }).notNull(),
    revision: integer('revision').notNull(),
    createdAt: at('created_at').notNull().defaultNow()
  },
  (t) => [index('referral_audits_partner_date_idx').on(t.partnerId, t.createdAt)]
)
export const referralVisits = pgTable(
  'referral_visits',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    partnerId: varchar('partner_id', { length: 36 })
      .notNull()
      .references(() => referralPartners.id),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull()
  },
  (t) => [index('referral_visits_expiry_idx').on(t.expiresAt)]
)
export const referralEvents = pgTable(
  'referral_events',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    partnerId: varchar('partner_id', { length: 36 })
      .notNull()
      .references(() => referralPartners.id),
    metric: varchar('metric', { length: 32 }).$type<ReferralMetric>().notNull(),
    occurredAt: at('occurred_at').notNull()
  },
  (t) => [
    index('referral_events_partner_date_idx').on(t.partnerId, t.occurredAt),
    index('referral_events_date_idx').on(t.occurredAt)
  ]
)
export const referralDailyCounts = pgTable(
  'referral_daily_counts',
  {
    partnerId: varchar('partner_id', { length: 36 })
      .notNull()
      .references(() => referralPartners.id),
    day: varchar('day', { length: 10 }).notNull(),
    metric: varchar('metric', { length: 32 }).$type<ReferralMetric>().notNull(),
    count: integer('count').notNull()
  },
  (t) => [primaryKey({ columns: [t.partnerId, t.day, t.metric] })]
)

// 公開コードや集計を読む経路に認証情報を載せない。
export const referralAccounts = pgTable('referral_accounts', {
  partnerId: varchar('partner_id', { length: 36 })
    .primaryKey()
    .references(() => referralPartners.id),
  inviteHash: varchar('invite_hash', { length: 64 }).unique(),
  inviteExpiresAt: at('invite_expires_at'),
  email: varchar('email', { length: 254 }).unique(),
  googleFirebaseUid: varchar('google_firebase_uid', { length: 128 }).unique(),
  verifiedAt: at('verified_at'),
  challengeId: varchar('challenge_id', { length: 36 }).unique(),
  codeHash: varchar('code_hash', { length: 64 }),
  codeExpiresAt: at('code_expires_at'),
  attempts: integer('attempts').notNull().default(0),
  sessionHash: varchar('session_hash', { length: 64 }).unique(),
  sessionExpiresAt: at('session_expires_at')
})
