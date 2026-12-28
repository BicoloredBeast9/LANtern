CREATE TABLE `ip_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`subnet_id` text NOT NULL,
	`address` text,
	`type` text NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subnet_id`) REFERENCES `subnets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ip_assignments_device` ON `ip_assignments` (`device_id`);--> statement-breakpoint
CREATE INDEX `ip_assignments_subnet` ON `ip_assignments` (`subnet_id`);--> statement-breakpoint
CREATE TABLE `pools` (
	`id` text PRIMARY KEY NOT NULL,
	`subnet_id` text NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`type` text NOT NULL,
	FOREIGN KEY (`subnet_id`) REFERENCES `subnets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `pools_subnet` ON `pools` (`subnet_id`);--> statement-breakpoint
CREATE TABLE `subnets` (
	`id` text PRIMARY KEY NOT NULL,
	`cidr` text NOT NULL,
	`gateway` text,
	`vlan_id` text,
	FOREIGN KEY (`vlan_id`) REFERENCES `vlans`(`id`) ON UPDATE no action ON DELETE no action
);
