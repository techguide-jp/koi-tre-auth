CREATE TABLE "story_journeys" (
	"uid" varchar(255) PRIMARY KEY NOT NULL,
	"partner" varchar(32),
	"deferred" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "story_journeys" ADD CONSTRAINT "story_journeys_uid_users_firebase_uid_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("firebase_uid") ON DELETE cascade ON UPDATE cascade;