ALTER TABLE `zones` ADD `vlan_id` text REFERENCES vlans(id);--> statement-breakpoint
ALTER TABLE `zones` ADD `pattern` text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `zones` ADD `locked` integer DEFAULT false NOT NULL;