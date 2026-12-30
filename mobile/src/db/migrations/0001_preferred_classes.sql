ALTER TABLE `calendar_events` ADD `is_preferred` integer DEFAULT true NOT NULL;--> statement-breakpoint
WITH `ranked` AS (
	SELECT
		`ce`.`uid`,
		`ce`.`user_calendar_id`,
		CASE
			WHEN ROW_NUMBER() OVER (
				PARTITION BY `ce`.`uid`, `ce`.`display_uid`
				ORDER BY
					-COALESCE(`uc`.`visible`, -1),
					`ce`.`source_order`,
					`ce`.`user_calendar_id`
			) = 1 THEN 1
			ELSE 0
		END AS `next_preferred`
	FROM `calendar_events` AS `ce`
	LEFT JOIN `user_calendars` AS `uc`
		ON `uc`.`id` = `ce`.`user_calendar_id`
)
UPDATE `calendar_events`
SET `is_preferred` = `ranked`.`next_preferred`
FROM `ranked`
WHERE `calendar_events`.`uid` = `ranked`.`uid`
	AND `calendar_events`.`user_calendar_id` = `ranked`.`user_calendar_id`
	AND `calendar_events`.`is_preferred` <> `ranked`.`next_preferred`;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `calendar_events_display_uid_idx` ON `calendar_events` (`display_uid`) WHERE "calendar_events"."display_uid" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `calendar_events_preferred_title_idx` ON `calendar_events` (`title`,`color`) WHERE "calendar_events"."is_preferred" = 1;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `calendar_events_exam_idx` ON `calendar_events` (`ends_at`,`starts_at`) WHERE "calendar_events"."type" = 'exam' and "calendar_events"."is_preferred" = 1;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `calendar_events_preferred_range_idx` ON `calendar_events` (`all_day`,`starts_at`,`ends_at`) WHERE "calendar_events"."is_preferred" = 1;
