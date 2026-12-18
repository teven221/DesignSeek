CREATE TABLE `tag_groups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sort_order` real DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tag_groups_name_unique` ON `tag_groups` (`name`);
--> statement-breakpoint
ALTER TABLE `tags` ADD `group_id` integer REFERENCES `tag_groups`(`id`) ON UPDATE no action ON DELETE set null;
--> statement-breakpoint
ALTER TABLE `tags` ADD `color` text;
--> statement-breakpoint
ALTER TABLE `tags` ADD `sort_order` real DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `tags` SET `sort_order` = (
  SELECT r.n * 10 FROM (SELECT `id`, ROW_NUMBER() OVER (ORDER BY `name`) AS n FROM `tags`) r WHERE r.`id` = `tags`.`id`
);
--> statement-breakpoint
ALTER TABLE `collections` ADD `icon` text;
--> statement-breakpoint
ALTER TABLE `collections` ADD `color` text;
