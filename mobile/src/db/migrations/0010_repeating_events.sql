CREATE TABLE `date_marks` (
	`id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`day` text NOT NULL,
	`hidden` integer NOT NULL,
	`field_states` text
);
--> statement-breakpoint
ALTER TABLE `personal_events` ADD `repeat` text;--> statement-breakpoint
ALTER TABLE `personal_events` ADD `part_of` text;--> statement-breakpoint
CREATE INDEX `personal_events_repeat_idx` ON `personal_events` (`uid`) WHERE "personal_events"."repeat" is not null;--> statement-breakpoint
CREATE INDEX `personal_events_part_of_idx` ON `personal_events` (("part_of" ->> 'event')) WHERE "personal_events"."part_of" is not null;