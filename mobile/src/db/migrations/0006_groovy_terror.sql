CREATE INDEX `calendar_events_range_idx` ON `calendar_events` (`all_day`,`starts_at`,`ends_at`);--> statement-breakpoint
CREATE INDEX `checklist_items_event_uid_idx` ON `checklist_items` (`event_uid`);--> statement-breakpoint
CREATE INDEX `personal_events_range_idx` ON `personal_events` (`starts_at`,`ends_at`);