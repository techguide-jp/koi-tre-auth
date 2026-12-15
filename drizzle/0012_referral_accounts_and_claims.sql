CREATE TABLE "referral_claims" (
	"uid" varchar(255) PRIMARY KEY NOT NULL,
	"partner_id" varchar(36) NOT NULL,
	"grant_id" varchar(255) NOT NULL,
	"nickname" varchar(30) NOT NULL,
	"partner_public_name" varchar(100) NOT NULL,
	"claimed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "referral_claims_grant_id_unique" UNIQUE("grant_id")
);
--> statement-breakpoint
CREATE TABLE "referral_accounts" (
	"partner_id" varchar(36) PRIMARY KEY NOT NULL,
	"invite_hash" varchar(64),
	"invite_expires_at" timestamp with time zone,
	"email" varchar(254),
	"verified_at" timestamp with time zone,
	"challenge_id" varchar(36),
	"code_hash" varchar(64),
	"code_expires_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"session_hash" varchar(64),
	"session_expires_at" timestamp with time zone,
	CONSTRAINT "referral_accounts_invite_hash_unique" UNIQUE("invite_hash"),
	CONSTRAINT "referral_accounts_email_unique" UNIQUE("email"),
	CONSTRAINT "referral_accounts_challenge_id_unique" UNIQUE("challenge_id"),
	CONSTRAINT "referral_accounts_session_hash_unique" UNIQUE("session_hash")
);
--> statement-breakpoint
ALTER TABLE "referral_claims" ADD CONSTRAINT "referral_claims_uid_users_firebase_uid_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("firebase_uid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_claims" ADD CONSTRAINT "referral_claims_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_claims" ADD CONSTRAINT "referral_claims_grant_id_credit_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."credit_grants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_accounts" ADD CONSTRAINT "referral_accounts_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "referral_claims_partner_date_idx" ON "referral_claims" USING btree ("partner_id","claimed_at");