import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { exercises, workoutSets } from "../db/schema";
import { normalizeExerciseName } from "./normalize";

export type ExerciseRecord = typeof exercises.$inferSelect;

export type ResolveExerciseResult =
  | { status: "resolved"; exercise: ExerciseRecord }
  | { status: "ambiguous"; candidates: ExerciseRecord[] }
  | { status: "not_found" };

async function exercisesVisibleTo(db: Db, userId: number) {
  return db
    .select()
    .from(exercises)
    .where(or(isNull(exercises.userId), eq(exercises.userId, userId)));
}

function exactTierMatchers(
  query: string,
  normalizedQuery: string,
): ((e: ExerciseRecord) => boolean)[] {
  return [
    (e) => e.name === query,
    (e) => e.aliases.includes(query),
    (e) =>
      normalizeExerciseName(e.name) === normalizedQuery ||
      e.aliases.some((a) => normalizeExerciseName(a) === normalizedQuery),
  ];
}

function fuzzyTierMatchers(normalizedQuery: string): ((e: ExerciseRecord) => boolean)[] {
  return [
    (e) =>
      normalizeExerciseName(e.name).startsWith(normalizedQuery) ||
      e.aliases.some((a) => normalizeExerciseName(a).startsWith(normalizedQuery)),
    (e) =>
      normalizeExerciseName(e.name).includes(normalizedQuery) ||
      e.aliases.some((a) => normalizeExerciseName(a).includes(normalizedQuery)),
  ];
}

async function resolveExerciseByTiers(
  db: Db,
  { userId }: { userId: number },
  tiers: ((e: ExerciseRecord) => boolean)[],
): Promise<ResolveExerciseResult> {
  const pool = await exercisesVisibleTo(db, userId);

  for (const matches of tiers) {
    const hits = pool.filter(matches);
    if (hits.length === 1) return { status: "resolved", exercise: hits[0] };
    if (hits.length > 1) return { status: "ambiguous", candidates: hits };
  }

  return { status: "not_found" };
}

export async function resolveExercise(
  db: Db,
  input: { userId: number; query: string },
): Promise<ResolveExerciseResult> {
  const normalizedQuery = normalizeExerciseName(input.query);
  return resolveExerciseByTiers(db, input, [
    ...exactTierMatchers(input.query, normalizedQuery),
    ...fuzzyTierMatchers(normalizedQuery),
  ]);
}

// Exact-match-only resolution (name / alias / normalized full match — no prefix or substring
// tiers). Used for destructive operations where a fuzzy hit like "ベンチ" silently matching
// "ベンチプレス" would delete the wrong thing (docs/design.md §7 誤操作対策).
export async function resolveExerciseExact(
  db: Db,
  input: { userId: number; query: string },
): Promise<ResolveExerciseResult> {
  const normalizedQuery = normalizeExerciseName(input.query);
  return resolveExerciseByTiers(db, input, exactTierMatchers(input.query, normalizedQuery));
}

export async function listExercises(
  db: Db,
  { userId, query }: { userId: number; query?: string },
): Promise<ExerciseRecord[]> {
  const pool = await exercisesVisibleTo(db, userId);
  if (!query) return pool;

  const normalizedQuery = normalizeExerciseName(query);
  return pool.filter(
    (e) =>
      normalizeExerciseName(e.name).includes(normalizedQuery) ||
      e.aliases.some((a) => normalizeExerciseName(a).includes(normalizedQuery)),
  );
}

export async function getExercisesByIds(
  db: Db,
  ids: number[],
): Promise<ExerciseRecord[]> {
  if (ids.length === 0) return [];
  return db.select().from(exercises).where(inArray(exercises.id, ids));
}

export type CreateUserExerciseInput = {
  userId: number;
  name: string;
  aliases?: string[];
  bodyPart: string;
  equipment?: string;
};

export type CreateUserExerciseResult =
  | { status: "created"; exercise: ExerciseRecord }
  | { status: "duplicate"; existing: ExerciseRecord };

export async function createUserExercise(
  db: Db,
  input: CreateUserExerciseInput,
): Promise<CreateUserExerciseResult> {
  const pool = await exercisesVisibleTo(db, input.userId);
  const normalizedName = normalizeExerciseName(input.name);
  const existing = pool.find(
    (e) =>
      normalizeExerciseName(e.name) === normalizedName ||
      e.aliases.some((a) => normalizeExerciseName(a) === normalizedName),
  );
  if (existing) return { status: "duplicate", existing };

  const [created] = await db
    .insert(exercises)
    .values({
      userId: input.userId,
      name: input.name,
      aliases: input.aliases ?? [],
      bodyPart: input.bodyPart,
      equipment: input.equipment,
    })
    .returning();
  return { status: "created", exercise: created };
}

export type DeleteUserExerciseInput = {
  userId: number;
  // Exactly one of exercise / exerciseId must be given (enforced at the MCP tool boundary).
  exercise?: string;
  exerciseId?: number;
  force?: boolean;
};

export type DeleteUserExerciseResult =
  | { status: "deleted"; exercise: ExerciseRecord; deletedSets: number }
  | { status: "preset_not_deletable"; exercise: ExerciseRecord }
  | { status: "has_sets"; exercise: ExerciseRecord; setsCount: number }
  | { status: "not_found" }
  | { status: "ambiguous"; candidates: ExerciseRecord[] };

export async function deleteUserExercise(
  db: Db,
  input: DeleteUserExerciseInput,
): Promise<DeleteUserExerciseResult> {
  let exercise: ExerciseRecord | undefined;

  if (input.exerciseId !== undefined) {
    const rows = await db.select().from(exercises).where(eq(exercises.id, input.exerciseId));
    exercise = rows[0];
    if (!exercise) return { status: "not_found" };
  } else if (input.exercise !== undefined) {
    const resolution = await resolveExerciseExact(db, {
      userId: input.userId,
      query: input.exercise,
    });
    if (resolution.status !== "resolved") return resolution;
    exercise = resolution.exercise;
  } else {
    return { status: "not_found" };
  }

  // Presets (userId === null) are never deletable. Another user's exercise is reported the
  // same as not_found rather than preset_not_deletable, so an exercise_id guess can't be used
  // to probe whether it belongs to someone else (docs/design.md §7 誤操作対策).
  if (exercise.userId === null) return { status: "preset_not_deletable", exercise };
  if (exercise.userId !== input.userId) return { status: "not_found" };

  if (!input.force) {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(workoutSets)
      .where(eq(workoutSets.exerciseId, exercise.id));
    if (count > 0) return { status: "has_sets", exercise, setsCount: count };

    await db
      .delete(exercises)
      .where(and(eq(exercises.id, exercise.id), eq(exercises.userId, input.userId)));

    return { status: "deleted", exercise, deletedSets: 0 };
  }

  // Both deletes run as one D1 batch so a mid-way failure can't leave sets deleted with the
  // exercise still present (D1 has no db.transaction(), batch is its atomic primitive).
  //
  // The sets delete is scoped by exercise only, deliberately: D1 enforces the workout_sets ->
  // exercises foreign key, so any row left pointing at this exercise makes the exercises delete
  // below fail. Adding `userId` here would trade an impossible state (only presets and your own
  // exercises are ever visible to logSets()/updateSet(), so nobody else can have sets on it) for
  // a raw FOREIGN KEY error in that same state.
  const [deletedSetRows] = await db.batch([
    db
      .delete(workoutSets)
      .where(eq(workoutSets.exerciseId, exercise.id))
      .returning({ id: workoutSets.id }),
    db
      .delete(exercises)
      .where(and(eq(exercises.id, exercise.id), eq(exercises.userId, input.userId))),
  ]);

  return { status: "deleted", exercise, deletedSets: deletedSetRows.length };
}
