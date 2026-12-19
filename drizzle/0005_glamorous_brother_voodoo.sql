CREATE TABLE `automatic_collection_failures` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`attempted_at` text NOT NULL,
	`vendor` text NOT NULL,
	`source_label` text NOT NULL,
	`source_url` text NOT NULL,
	`status` text NOT NULL,
	`reason` text NOT NULL
);
