import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export type Measure = "reps" | "duration";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull(),
  name: text("name"),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
}, (table) => ({
  emailUnique: uniqueIndex("users_email_unique").on(table.email),
}));

export const allowedEmails = sqliteTable("allowed_emails", {
  email: text("email").primaryKey(),
  invitedAt: text("invited_at").notNull().default(sql`(current_timestamp)`),
});

export const exercises = sqliteTable("exercises", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").references(() => users.id),
  name: text("name").notNull(),
  aliases: text("aliases", { mode: "json" }).notNull().$type<string[]>(),
  bodyPart: text("body_part").notNull(),
  equipment: text("equipment"),
  // "reps" counts repetitions, "duration" counts seconds held/performed (docs/design.md §5.2).
  // Added with a default so the ALTER TABLE in 0003 leaves every existing row on "reps".
  measure: text("measure").notNull().default("reps").$type<Measure>(),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

export const workoutSets = sqliteTable("workout_sets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id),
  exerciseId: integer("exercise_id").notNull().references(() => exercises.id),
  performedOn: text("performed_on").notNull(),
  weightKg: real("weight_kg"),
  reps: integer("reps").notNull(),
  // Set only for exercises whose measure is "duration"; NULL for "reps" exercises. Duration
  // sets still carry reps = 1 (one hold), so reps stays NOT NULL (docs/design.md §5.2).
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
