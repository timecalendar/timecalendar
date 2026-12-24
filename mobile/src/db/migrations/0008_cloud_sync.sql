CREATE TABLE `class_marks` (
	`key` text PRIMARY KEY NOT NULL,
	`class` text,
	`class_uid` text,
	`hidden` integer,
	`exam` text,
	`field_states` text
);
--> statement-breakpoint
CREATE TABLE `imported_texts` (
	`storage_key` text PRIMARY KEY NOT NULL,
	`content` text NOT NULL,
	`imported_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `offered_texts` (
	`kind` text NOT NULL,
	`record` text NOT NULL,
	`fields` text NOT NULL,
	`tasks` text DEFAULT '[]' NOT NULL,
	`typed_here` integer NOT NULL,
	`created_at` text NOT NULL,
	`shown_at` text,
	`closed_at` text,
	PRIMARY KEY(`kind`, `record`)
);
--> statement-breakpoint
CREATE TABLE `set_aside_copies` (
	`id` text PRIMARY KEY NOT NULL,
	`account` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `set_aside_rows` (
	`copy_id` text NOT NULL,
	`table_name` text NOT NULL,
	`row_key` text NOT NULL,
	`content` text NOT NULL,
	PRIMARY KEY(`copy_id`, `table_name`, `row_key`)
);
--> statement-breakpoint
CREATE TABLE `sync_differences` (
	`kind` text NOT NULL,
	`record` text NOT NULL,
	`field` text NOT NULL,
	`label` text,
	`device_value` text,
	`account_value` text,
	`joined_at` text NOT NULL,
	PRIMARY KEY(`kind`, `record`, `field`)
);
--> statement-breakpoint
CREATE TABLE `sync_download` (
	`id` integer PRIMARY KEY NOT NULL,
	`account` text NOT NULL,
	`server` text NOT NULL,
	`epoch` text,
	`position` integer DEFAULT 0 NOT NULL,
	`restores` text DEFAULT '[]' NOT NULL,
	`count` integer,
	`is_complete` integer DEFAULT false NOT NULL,
	`started_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_download_records` (
	`kind` text NOT NULL,
	`record` text NOT NULL,
	`version` integer NOT NULL,
	`content` text NOT NULL,
	PRIMARY KEY(`kind`, `record`)
);
--> statement-breakpoint
CREATE TABLE `sync_queue` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`change_id` text NOT NULL,
	`account` text NOT NULL,
	`server` text NOT NULL,
	`kind` text NOT NULL,
	`record` text NOT NULL,
	`action` text NOT NULL,
	`fields` text DEFAULT '[]' NOT NULL,
	`at` text,
	`seen` integer NOT NULL,
	`replaces` text DEFAULT '[]' NOT NULL,
	`sent_at` text,
	`accepted_version` integer,
	`refusal` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sync_queue_change_id_unique` ON `sync_queue` (`change_id`);--> statement-breakpoint
CREATE INDEX `sync_queue_record_idx` ON `sync_queue` (`kind`,`record`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'off' NOT NULL,
	`session` integer DEFAULT 0 NOT NULL,
	`account` text,
	`server` text,
	`epoch` text,
	`position` integer DEFAULT 0 NOT NULL,
	`restores` text DEFAULT '[]' NOT NULL,
	`format` integer,
	`wanted_download` text,
	`compared_counts` text,
	`last_synced_at` text,
	`support_code` text,
	`stop_reason` text,
	`stopped_at` text
);
--> statement-breakpoint
CREATE TABLE `sync_unknown` (
	`kind` text NOT NULL,
	`record` text NOT NULL,
	`fields` text NOT NULL,
	`whole` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`kind`, `record`)
);
--> statement-breakpoint
ALTER TABLE `checklist_items` ADD `owner_class` text;--> statement-breakpoint
ALTER TABLE `checklist_items` ADD `position` text;--> statement-breakpoint
ALTER TABLE `personal_events` ADD `field_states` text;--> statement-breakpoint
ALTER TABLE `subject_overrides` ADD `exam` text;--> statement-breakpoint
ALTER TABLE `subject_overrides` ADD `hidden` integer;--> statement-breakpoint
ALTER TABLE `subject_overrides` ADD `field_states` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `subscription_id` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `color` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `unavailable_since` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `field_states` text;--> statement-breakpoint
CREATE UNIQUE INDEX `user_calendars_subscription_id_unique` ON `user_calendars` (`subscription_id`);