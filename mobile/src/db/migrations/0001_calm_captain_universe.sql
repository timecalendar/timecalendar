CREATE INDEX `activity_logs_created_at_id_idx` ON `activity_logs` (`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `calendar_events_display_uid_idx` ON `calendar_events` (`display_uid`) WHERE "calendar_events"."display_uid" is not null;--> statement-breakpoint
CREATE INDEX `calendar_events_exam_idx` ON `calendar_events` (`ends_at`,`starts_at`) WHERE "calendar_events"."type" = 'exam';--> statement-breakpoint
CREATE INDEX `calendar_events_title_idx` ON `calendar_events` (`title`);--> statement-breakpoint
CREATE INDEX `calendar_events_calendar_order_idx` ON `calendar_events` (`user_calendar_id`,`source_order`);