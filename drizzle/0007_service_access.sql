ALTER TABLE `devices` ADD `service_port` integer;--> statement-breakpoint
ALTER TABLE `devices` ADD `domain` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `devices` ADD `access` text;