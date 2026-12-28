CREATE TABLE `__new_calendar_events` (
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
INSERT INTO `__new_calendar_events`("uid", "title", "color", "group_color", "starts_at", "ends_at", "exported_at", "location", "description", "all_day", "teachers", "tags", "fields", "type", "user_calendar_id") SELECT "uid", "title", "color", "group_color", "starts_at", "ends_at", "exported_at", "location", "description", "all_day", "teachers", "tags", "fields", "type", "user_calendar_id" FROM `calendar_events`;--> statement-breakpoint
DROP TABLE `calendar_events`;--> statement-breakpoint
ALTER TABLE `__new_calendar_events` RENAME TO `calendar_events`;--> statement-breakpoint
CREATE INDEX `calendar_events_range_idx` ON `calendar_events` (`all_day`,`starts_at`,`ends_at`);
