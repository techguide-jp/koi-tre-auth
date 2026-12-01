CREATE TABLE "referral_daily_counts" (
	"partner_id" varchar(36) NOT NULL,
	"day" varchar(10) NOT NULL,
	"metric" varchar(32) NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "referral_daily_counts_partner_id_day_metric_pk" PRIMARY KEY("partner_id","day","metric")
);
--> statement-breakpoint
CREATE TABLE "referral_events" (
	"id" varchar(100) PRIMARY KEY NOT NULL,
	"partner_id" varchar(36) NOT NULL,
	"metric" varchar(32) NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referral_partner_audits" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"partner_id" varchar(36) NOT NULL,
	"action" varchar(24) NOT NULL,
	"actor" varchar(255) NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referral_partners" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"code" varchar(24) NOT NULL,
	"name" varchar(100) NOT NULL,
	"public_name" varchar(100) NOT NULL,
	"message" varchar(400) DEFAULT '' NOT NULL,
	"memo" varchar(1000) DEFAULT '' NOT NULL,
	"status" varchar(16) DEFAULT 'draft' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_by" varchar(255) NOT NULL,
	"updated_by" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_partners_code_unique" UNIQUE("code"),
	CONSTRAINT "referral_partners_status_check" CHECK ("referral_partners"."status" in ('draft','active','paused'))
);
--> statement-breakpoint
CREATE TABLE "referral_visits" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"partner_id" varchar(36) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guest_practices" ADD COLUMN "referral_partner_id" varchar(36);--> statement-breakpoint
ALTER TABLE "guest_practices" ADD COLUMN "referral_visit_id" varchar(64);--> statement-breakpoint
ALTER TABLE "guest_practices" ADD COLUMN "referral_recorded" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_practices" ADD COLUMN "referral_closed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "referral_partner_id" varchar(36);--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "referral_visit_id" varchar(64);--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "referral_recorded" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "referral_closed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_daily_counts" ADD CONSTRAINT "referral_daily_counts_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_events" ADD CONSTRAINT "referral_events_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_partner_audits" ADD CONSTRAINT "referral_partner_audits_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_visits" ADD CONSTRAINT "referral_visits_partner_id_referral_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "referral_events_partner_date_idx" ON "referral_events" USING btree ("partner_id","occurred_at");--> statement-breakpoint
CREATE INDEX "referral_events_date_idx" ON "referral_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "referral_audits_partner_date_idx" ON "referral_partner_audits" USING btree ("partner_id","created_at");--> statement-breakpoint
CREATE INDEX "referral_visits_expiry_idx" ON "referral_visits" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "guest_practices" ADD CONSTRAINT "guest_practices_referral_partner_id_referral_partners_id_fk" FOREIGN KEY ("referral_partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_practices" ADD CONSTRAINT "guest_practices_referral_visit_id_referral_visits_id_fk" FOREIGN KEY ("referral_visit_id") REFERENCES "public"."referral_visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practices" ADD CONSTRAINT "practices_referral_partner_id_referral_partners_id_fk" FOREIGN KEY ("referral_partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practices" ADD CONSTRAINT "practices_referral_visit_id_referral_visits_id_fk" FOREIGN KEY ("referral_visit_id") REFERENCES "public"."referral_visits"("id") ON DELETE set null ON UPDATE no action;