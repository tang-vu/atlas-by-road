CREATE TABLE `feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `feedback_updated` ON `feedback` (`updated_at`,`id`);--> statement-breakpoint
CREATE INDEX `feedback_created` ON `feedback` (`created_at`);