ALTER TABLE `exercises` ADD `measure` text DEFAULT 'reps' NOT NULL;--> statement-breakpoint
ALTER TABLE `workout_sets` ADD `duration_sec` integer;