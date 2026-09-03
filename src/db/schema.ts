import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull(),
  name: text("name"),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
}, (table) => ({
  emailUnique: uniqueIndex("users_email_unique").on(table.email),
}));

// Unused since registration was opened to any Google account (FUJ-767). Kept so this stays a
// pure code change: per README's destructive-migration rule, the DROP TABLE goes in a separate
// merge after this one is deployed.
export const allowedEmails = sqliteTable("allowed_emails", {
  email: text("email").primaryKey(),
  invitedAt: text("invited_at").notNull().default(sql`(current_timestamp)`),
});

export type Measure = "reps" | "duration";

export const exercises = sqliteTable("exercises", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").references(() => users.id),
  name: text("name").notNull(),
  aliases: text("aliases", { mode: "json" }).notNull().$type<string[]>(),
  bodyPart: text("body_part").notNull(),
  equipment: text("equipment"),
  // 'reps' (default) or 'duration' — see workout_sets.durationSec below.
  measure: text("measure").notNull().default("reps").$type<Measure>(),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

export const workoutSets = sqliteTable("workout_sets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id),
  exerciseId: integer("exercise_id").notNull().references(() => exercises.id),
  performedOn: text("performed_on").notNull(),
  // Negative = assist weight for a bodyweight exercise (docs/design.md §5.1), NULL = bodyweight.
  weightKg: real("weight_kg"),
  reps: integer("reps").notNull(),
  // Set only for exercises.measure = 'duration'; reps is fixed at 1 for those (docs/design.md §5.2).
  durationSec: integer("duration_sec"),
  setIndex: integer("set_index").notNull(),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
}, (table) => ({
  byUserExerciseWeight: index("workout_sets_user_exercise_weight_idx").on(
    table.userId,
    table.exerciseId,
    table.weightKg,
  ),
  byUserPerformedOn: index("workout_sets_user_performed_on_idx").on(
    table.userId,
    table.performedOn,
  ),
}));
