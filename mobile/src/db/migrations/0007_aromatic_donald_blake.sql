CREATE TABLE `subject_overrides` (
	`normalized_key` text PRIMARY KEY NOT NULL,
	`raw_title` text NOT NULL,
	`custom_title` text,
	`custom_color` text,
	`emoji` text,
	`note` text,
	`updated_at` text NOT NULL
);
