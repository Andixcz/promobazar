CREATE TABLE "marketplace_order_message" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"author_user_id" text NOT NULL,
	"body" varchar(5000) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "marketplace_order_message" ADD CONSTRAINT "marketplace_order_message_order_id_marketplace_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."marketplace_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_order_message" ADD CONSTRAINT "marketplace_order_message_author_user_id_member_profile_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."member_profile"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "marketplace_order_message_order_created_idx" ON "marketplace_order_message" USING btree ("order_id","created_at");