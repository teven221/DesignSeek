ALTER TABLE `collections` ADD `parent_id` integer REFERENCES `collections`(`id`) ON UPDATE no action ON DELETE set null;--> statement-breakpoint
ALTER TABLE `collections` ADD `sort_order` real DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `collections` SET `sort_order` = (
  SELECT r.n * 10 FROM (SELECT `id`, ROW_NUMBER() OVER (ORDER BY `name`) AS n FROM `collections`) r WHERE r.`id` = `collections`.`id`
);
