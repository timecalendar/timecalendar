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
	`tasks` text NOT NULL,
	`deleted_here` integer NOT NULL,
	`offered_at` text NOT NULL,
	`closed` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`kind`, `record`)
);
--> statement-breakpoint
CREATE TABLE `set_aside_rows` (
	`table_name` text NOT NULL,
	`row_key` text NOT NULL,
	`content` text NOT NULL,
	PRIMARY KEY(`table_name`, `row_key`)
);
--> statement-breakpoint
CREATE TABLE `sync_download_records` (
	`kind` text NOT NULL,
	`record` text NOT NULL,
	`content` text NOT NULL,
	PRIMARY KEY(`kind`, `record`)
);
--> statement-breakpoint
CREATE TABLE `sync_queue` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`change_id` text NOT NULL,
	`kind` text NOT NULL,
	`record` text NOT NULL,
	`action` text NOT NULL,
	`fields` text NOT NULL,
	`at` text,
	`seen` integer NOT NULL,
	`replaces` text NOT NULL,
	`accepted` integer,
	`refused` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sync_queue_change_id_unique` ON `sync_queue` (`change_id`);--> statement-breakpoint
CREATE INDEX `sync_queue_record_idx` ON `sync_queue` (`kind`,`record`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`memory` text,
	`download` text,
	`set_aside_at` text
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
ALTER TABLE `checklist_items` ADD `owner` text;--> statement-breakpoint
ALTER TABLE `checklist_items` ADD `position` text;--> statement-breakpoint
ALTER TABLE `checklist_items` ADD `field_states` text;--> statement-breakpoint
ALTER TABLE `personal_events` ADD `exam` text;--> statement-breakpoint
ALTER TABLE `personal_events` ADD `field_states` text;--> statement-breakpoint
ALTER TABLE `subject_overrides` ADD `exam` text;--> statement-breakpoint
ALTER TABLE `subject_overrides` ADD `hidden` integer;--> statement-breakpoint
ALTER TABLE `subject_overrides` ADD `field_states` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `subscription_id` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `color` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `server_name` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `unavailable_since` text;--> statement-breakpoint
ALTER TABLE `user_calendars` ADD `field_states` text;--> statement-breakpoint
CREATE UNIQUE INDEX `user_calendars_subscription_id_unique` ON `user_calendars` (`subscription_id`);