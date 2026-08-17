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
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

export const workoutSets = sqliteTable("workout_sets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id),
  exerciseId: integer("exercise_id").notNull().references(() => exercises.id),
  performedOn: text("performed_on").notNull(),
  weightKg: real("weight_kg").notNull(),
  reps: integer("reps").notNull(),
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
