CREATE TABLE `activity_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`calendar_id` text NOT NULL,
	`calendar_name` text NOT NULL,
	`change_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `activity_logs_created_at_idx` ON `activity_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `activity_logs_calendar_id_idx` ON `activity_logs` (`calendar_id`);--> statement-breakpoint
CREATE TABLE `activity_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_read_at` text,
	`unread_count` integer DEFAULT 0 NOT NULL,
	`last_successful_refresh_at` text,
	`older_page_cursor` text,
	`older_page_complete` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `calendar_events` (
	`uid` text NOT NULL,
	`display_uid` text,
	`source_order` integer DEFAULT 0 NOT NULL,
	`title` text NOT NULL,
	`color` text NOT NULL,
	`group_color` text NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text NOT NULL,
	`exported_at` text NOT NULL,
	`location` text,
	`description` text,
	`all_day` integer NOT NULL,
	`teachers` text NOT NULL,
	`tags` text NOT NULL,
	`fields` text,
	`type` text NOT NULL,
	`user_calendar_id` text NOT NULL,
	PRIMARY KEY(`uid`, `user_calendar_id`)
);
--> statement-breakpoint
CREATE INDEX `calendar_events_range_idx` ON `calendar_events` (`all_day`,`starts_at`,`ends_at`);--> statement-breakpoint
CREATE TABLE `checklist_items` (
	`uuid` text PRIMARY KEY NOT NULL,
	`event_uid` text NOT NULL,
	`content` text NOT NULL,
	`is_checked` integer NOT NULL,
	`created_at` text,
	`updated_at` text,
	`deleted_at` text,
	`owner` text,
	`position` text,
	`field_states` text
);
--> statement-breakpoint
CREATE INDEX `checklist_items_event_uid_idx` ON `checklist_items` (`event_uid`);--> statement-breakpoint
CREATE TABLE `class_marks` (
	`key` text PRIMARY KEY NOT NULL,
	`class` text,
	`class_uid` text,
	`hidden` integer,
	`exam` text,
	`field_states` text
);
--> statement-breakpoint
CREATE TABLE `date_marks` (
	`id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`day` text NOT NULL,
	`hidden` integer NOT NULL,
	`field_states` text
);
--> statement-breakpoint
CREATE TABLE `imported_texts` (
	`storage_key` text PRIMARY KEY NOT NULL,
	`imported_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `legacy_migration_report_outbox` (
	`report_id` text PRIMARY KEY NOT NULL,
	`payload_json` text NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text,
	`delivered_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `legacy_migration_run` (
	`id` integer PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`report_id` text NOT NULL,
	`attempt_count` integer NOT NULL,
	`started_at` text NOT NULL,
	`completed_at` text,
	`source_version` integer,
	`source_size_bytes` integer,
	`source_fingerprint` text,
	`sqlite_committed` integer DEFAULT 0 NOT NULL,
	`preference_progress` text DEFAULT '{"version":1,"participants":{}}' NOT NULL,
	`counters_json` text DEFAULT '{}' NOT NULL,
	`error_codes_json` text DEFAULT '[]' NOT NULL,
	`terminal_outcome` text,
	CONSTRAINT "legacy_migration_singleton" CHECK("legacy_migration_run"."id" = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `legacy_migration_run_report_id_unique` ON `legacy_migration_run` (`report_id`);--> statement-breakpoint
CREATE TABLE `offered_texts` (
	`kind` text NOT NULL,
	`record` text NOT NULL,
	`fields` text NOT NULL,
	`tasks` text NOT NULL,
	`deleted_here` integer NOT NULL,
	`offered_at` text NOT NULL,
	`closed` integer DEFAULT false NOT NULL,
	`restored` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`kind`, `record`)
);
--> statement-breakpoint
CREATE TABLE `personal_events` (
	`uid` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`color` text NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text NOT NULL,
	`exported_at` text NOT NULL,
	`location` text,
	`description` text,
	`exam` text,
	`field_states` text,
	`repeat` text,
	`part_of` text
);
--> statement-breakpoint
CREATE INDEX `personal_events_range_idx` ON `personal_events` (`starts_at`,`ends_at`);--> statement-breakpoint
CREATE INDEX `personal_events_repeat_idx` ON `personal_events` (`uid`) WHERE "personal_events"."repeat" is not null;--> statement-breakpoint
CREATE INDEX `personal_events_part_of_idx` ON `personal_events` (("part_of" ->> 'event')) WHERE "personal_events"."part_of" is not null;--> statement-breakpoint
CREATE TABLE `set_aside_rows` (
	`table_name` text NOT NULL,
	`row_key` text NOT NULL,
	`content` text NOT NULL,
	PRIMARY KEY(`table_name`, `row_key`)
);
--> statement-breakpoint
CREATE TABLE `subject_overrides` (
	`normalized_key` text PRIMARY KEY NOT NULL,
	`raw_title` text NOT NULL,
	`custom_title` text,
	`custom_color` text,
	`emoji` text,
	`note` text,
	`updated_at` text NOT NULL,
	`exam` text,
	`hidden` integer,
	`field_states` text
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
CREATE TABLE `user_calendars` (
	`id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`name` text NOT NULL,
	`school_name` text,
	`school_id` text,
	`last_updated_at` text NOT NULL,
	`created_at` text NOT NULL,
	`visible` integer DEFAULT true NOT NULL,
	`subscription_id` text NOT NULL,
	`color` text,
	`server_name` text,
	`unavailable_since` text,
	`awaiting_classes` integer DEFAULT false NOT NULL,
	`field_states` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_calendars_subscription_id_unique` ON `user_calendars` (`subscription_id`);