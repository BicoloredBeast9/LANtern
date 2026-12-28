CREATE TABLE `port_tagged_vlans` (
	`id` text PRIMARY KEY NOT NULL,
	`port_id` text NOT NULL,
	`vlan_id` text NOT NULL,
	FOREIGN KEY (`port_id`) REFERENCES `ports`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vlan_id`) REFERENCES `vlans`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `port_tagged_vlans_port_vlan` ON `port_tagged_vlans` (`port_id`,`vlan_id`);--> statement-breakpoint
CREATE TABLE `ssid_access_points` (
	`id` text PRIMARY KEY NOT NULL,
	`ssid_id` text NOT NULL,
	`device_id` text NOT NULL,
	FOREIGN KEY (`ssid_id`) REFERENCES `ssids`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ssid_access_points_ssid_device` ON `ssid_access_points` (`ssid_id`,`device_id`);--> statement-breakpoint
CREATE TABLE `ssids` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`vlan_id` text,
	`band` text NOT NULL,
	FOREIGN KEY (`vlan_id`) REFERENCES `vlans`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `vlans` (
	`id` text PRIMARY KEY NOT NULL,
	`vid` integer NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `links` ADD `ssid_id` text REFERENCES ssids(id);--> statement-breakpoint
ALTER TABLE `ports` ADD `untagged_vlan_id` text REFERENCES vlans(id);