CREATE TABLE `ad_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`listing_id` integer,
	`from_date` text NOT NULL,
	`to_date` text NOT NULL,
	`spend_cents` integer NOT NULL,
	`ad_revenue_cents` integer DEFAULT 0 NOT NULL,
	`ad_orders` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ad_entries_shop_idx` ON `ad_entries` (`shop_id`,`from_date`);--> statement-breakpoint
CREATE INDEX `ad_entries_listing_idx` ON `ad_entries` (`listing_id`);--> statement-breakpoint
CREATE TABLE `deposits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`deposit_date` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`note` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `deposits_shop_idx` ON `deposits` (`shop_id`,`deposit_date`);--> statement-breakpoint
CREATE TABLE `fee_schedules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`effective_from` text,
	`txn_bp` integer NOT NULL,
	`proc_bp` integer NOT NULL,
	`proc_fixed_cents` integer NOT NULL,
	`renewal_cents` integer NOT NULL,
	`renewal_on` integer NOT NULL,
	`offsite_bp` integer NOT NULL,
	`offsite_cap_cents` integer NOT NULL,
	`refund_txn` integer NOT NULL,
	`refund_proc` integer NOT NULL,
	`refund_offsite` integer NOT NULL,
	`label` text NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `fee_schedules_shop_idx` ON `fee_schedules` (`shop_id`,`effective_from`);--> statement-breakpoint
CREATE TABLE `imports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`kind` text NOT NULL,
	`file_name` text,
	`at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	`rows` integer DEFAULT 0 NOT NULL,
	`created` integer DEFAULT 0 NOT NULL,
	`skipped` integer DEFAULT 0 NOT NULL,
	`updated` integer DEFAULT 0 NOT NULL,
	`errors` text DEFAULT '[]' NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `imports_shop_idx` ON `imports` (`shop_id`);--> statement-breakpoint
CREATE TABLE `listings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`name` text NOT NULL,
	`photo_path` text,
	`etsy_listing_id` text,
	`sku` text,
	`price_cents` integer DEFAULT 0 NOT NULL,
	`default_label_cents` integer DEFAULT 0 NOT NULL,
	`labor_minutes` integer,
	`needs_cost` integer DEFAULT false NOT NULL,
	`archived_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `listings_shop_idx` ON `listings` (`shop_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `listings_shop_etsy_uq` ON `listings` (`shop_id`,`etsy_listing_id`) WHERE etsy_listing_id IS NOT NULL;--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`listing_id` integer NOT NULL,
	`variation_id` integer,
	`qty` integer NOT NULL,
	`unit_price_cents` integer NOT NULL,
	`item_discount_cents` integer DEFAULT 0 NOT NULL,
	`etsy_transaction_id` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variation_id`) REFERENCES `variations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `order_items_order_idx` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_items_listing_idx` ON `order_items` (`listing_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`etsy_order_id` text,
	`order_date` text NOT NULL,
	`shipping_cents` integer DEFAULT 0 NOT NULL,
	`shipping_discount_cents` integer DEFAULT 0 NOT NULL,
	`coupon_cents` integer DEFAULT 0 NOT NULL,
	`gift_wrap_cents` integer DEFAULT 0 NOT NULL,
	`sales_tax_cents` integer DEFAULT 0 NOT NULL,
	`offsite` integer DEFAULT false NOT NULL,
	`label_cents` integer,
	`label_on_etsy` integer DEFAULT true NOT NULL,
	`proc_fee_actual_cents` integer,
	`source` text DEFAULT 'manual' NOT NULL,
	`edited_by_user` integer DEFAULT false NOT NULL,
	`note` text,
	`imported_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `orders_shop_date_idx` ON `orders` (`shop_id`,`order_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_shop_etsy_uq` ON `orders` (`shop_id`,`etsy_order_id`) WHERE etsy_order_id IS NOT NULL;--> statement-breakpoint
CREATE TABLE `overheads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`month` text NOT NULL,
	`name` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`repeats` integer DEFAULT false NOT NULL,
	`end_month` text,
	`charged_by_etsy` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `overheads_shop_idx` ON `overheads` (`shop_id`,`month`);--> statement-breakpoint
CREATE TABLE `refunds` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`refund_date` text NOT NULL,
	`full` integer DEFAULT false NOT NULL,
	`amount_cents` integer NOT NULL,
	`restockable` integer DEFAULT false NOT NULL,
	`return_label_cents` integer DEFAULT 0 NOT NULL,
	`return_label_on_etsy` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `refunds_order_uq` ON `refunds` (`order_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shops` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`etsy_shop` text,
	`color` text DEFAULT 'moss' NOT NULL,
	`offsite_bp` integer DEFAULT 1500 NOT NULL,
	`offsite_opted_out` integer DEFAULT false NOT NULL,
	`labor_on` integer DEFAULT false NOT NULL,
	`labor_rate_cents` integer DEFAULT 1800 NOT NULL,
	`track_from` text NOT NULL,
	`opening_balance_cents` integer DEFAULT 0 NOT NULL,
	`archived_at` text,
	`sort` integer DEFAULT 0 NOT NULL,
	`is_sample` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `shops_sort_idx` ON `shops` (`sort`);--> statement-breakpoint
CREATE TABLE `unit_costs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`listing_id` integer NOT NULL,
	`variation_id` integer,
	`effective_from` text,
	`cost_cents` integer NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variation_id`) REFERENCES `variations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `unit_costs_listing_idx` ON `unit_costs` (`listing_id`,`variation_id`,`effective_from`);--> statement-breakpoint
CREATE TABLE `variations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`listing_id` integer NOT NULL,
	`name` text NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `variations_listing_idx` ON `variations` (`listing_id`);