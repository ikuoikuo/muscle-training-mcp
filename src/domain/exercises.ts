import { eq, isNull, or } from "drizzle-orm";
import type { Db } from "../db/client";
import { exercises } from "../db/schema";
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

export async function resolveExercise(
  db: Db,
  { userId, query }: { userId: number; query: string },
): Promise<ResolveExerciseResult> {
  const pool = await exercisesVisibleTo(db, userId);
  const normalizedQuery = normalizeExerciseName(query);

  const tiers: ((e: ExerciseRecord) => boolean)[] = [
    (e) => e.name === query,
    (e) => e.aliases.includes(query),
    (e) =>
      normalizeExerciseName(e.name) === normalizedQuery ||
      e.aliases.some((a) => normalizeExerciseName(a) === normalizedQuery),
    (e) =>
      normalizeExerciseName(e.name).startsWith(normalizedQuery) ||
      e.aliases.some((a) => normalizeExerciseName(a).startsWith(normalizedQuery)),
    (e) =>
      normalizeExerciseName(e.name).includes(normalizedQuery) ||
      e.aliases.some((a) => normalizeExerciseName(a).includes(normalizedQuery)),
  ];

  for (const matches of tiers) {
    const hits = pool.filter(matches);
    if (hits.length === 1) return { status: "resolved", exercise: hits[0] };
    if (hits.length > 1) return { status: "ambiguous", candidates: hits };
  }

  return { status: "not_found" };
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
