CREATE TABLE "agent_keys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"digest" text NOT NULL,
	"owner" uuid NOT NULL,
	"name" text NOT NULL,
	"created" bigint NOT NULL,
	"until" bigint NOT NULL,
	CONSTRAINT "agent_keys_digest_unique" UNIQUE("digest")
);

CREATE TABLE "courses" (
	"workspace" text NOT NULL,
	"id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"summary" json NOT NULL,
	"data" json NOT NULL,
	CONSTRAINT "courses_workspace_id_pk" PRIMARY KEY("workspace","id")
);

CREATE TABLE "sqlite_imports" (
	"home" text PRIMARY KEY NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "logins" (
	"digest" text PRIMARY KEY NOT NULL,
	"realm" text NOT NULL,
	"until" bigint NOT NULL,
	"data" text NOT NULL
);

CREATE TABLE "people" (
	"id" uuid PRIMARY KEY NOT NULL,
	"realm" text NOT NULL,
	"subject" text NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"theme" text DEFAULT 'light' NOT NULL,
	CONSTRAINT "people_realm_subject_unique" UNIQUE("realm","subject")
);

CREATE TABLE "sessions" (
	"digest" text PRIMARY KEY NOT NULL,
	"owner" uuid NOT NULL,
	"until" bigint NOT NULL,
	"marker" uuid NOT NULL
);

CREATE TABLE "spaces" (
	"owner" uuid NOT NULL,
	"name" text NOT NULL,
	"id" uuid NOT NULL,
	"position" bigserial NOT NULL,
	CONSTRAINT "spaces_owner_name_pk" PRIMARY KEY("owner","name"),
	CONSTRAINT "spaces_id_unique" UNIQUE("id")
);

ALTER TABLE "agent_keys" ADD CONSTRAINT "agent_keys_owner_people_id_fk" FOREIGN KEY ("owner") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_owner_people_id_fk" FOREIGN KEY ("owner") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "spaces" ADD CONSTRAINT "spaces_owner_people_id_fk" FOREIGN KEY ("owner") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "agent_keys_owner_created_index" ON "agent_keys" USING btree ("owner","created");
CREATE INDEX "logins_until_index" ON "logins" USING btree ("until");
CREATE INDEX "sessions_until_index" ON "sessions" USING btree ("until");