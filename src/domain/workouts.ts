import { and, desc, eq, max, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { workoutSets } from "../db/schema";
import { resolveExercise, type ExerciseRecord } from "./exercises";
import { todayInJst } from "./date";

export type LogSetsInput = {
  userId: number;
  exercise: string;
  weightKg: number;
  reps: number | number[];
  sets?: number;
  performedOn?: string;
  now?: Date;
};

export type LogSetsResult =
  | {
      status: "logged";
      exerciseName: string;
      setsInserted: number;
      bestReps: { value: number; isNewBest: boolean };
    }
  | { status: "ambiguous"; candidates: ExerciseRecord[] }
  | { status: "not_found" };

export async function logSets(
  db: Db,
  input: LogSetsInput,
): Promise<LogSetsResult> {
  const resolution = await resolveExercise(db, {
    userId: input.userId,
    query: input.exercise,
  });
  if (resolution.status !== "resolved") return resolution;

  const exercise = resolution.exercise;
  const performedOn = input.performedOn ?? todayInJst(input.now ?? new Date());
  const repsPerSet = Array.isArray(input.reps)
    ? input.reps
    : Array.from({ length: input.sets ?? 1 }, () => input.reps as number);

  const [{ maxSetIndex }] = await db
    .select({ maxSetIndex: max(workoutSets.setIndex) })
    .from(workoutSets)
    .where(
      and(
        eq(workoutSets.userId, input.userId),
        eq(workoutSets.exerciseId, exercise.id),
        eq(workoutSets.performedOn, performedOn),
      ),
    );
  const startIndex = (maxSetIndex ?? 0) + 1;

  const previousBest = await bestRepsAtWeight(db, {
    userId: input.userId,
    exerciseId: exercise.id,
    weightKg: input.weightKg,
  });

  await db.insert(workoutSets).values(
    repsPerSet.map((reps, i) => ({
      userId: input.userId,
      exerciseId: exercise.id,
      performedOn,
      weightKg: input.weightKg,
      reps,
      setIndex: startIndex + i,
    })),
  );

  const newBest = Math.max(previousBest ?? 0, ...repsPerSet);

  return {
    status: "logged",
    exerciseName: exercise.name,
    setsInserted: repsPerSet.length,
    bestReps: {
      value: newBest,
      isNewBest: previousBest === null || newBest > previousBest,
    },
  };
}

async function bestRepsAtWeight(
  db: Db,
  {
    userId,
    exerciseId,
    weightKg,
  }: { userId: number; exerciseId: number; weightKg: number },
): Promise<number | null> {
  const [row] = await db
    .select({ maxReps: max(workoutSets.reps) })
    .from(workoutSets)
    .where(
      and(
        eq(workoutSets.userId, userId),
        eq(workoutSets.exerciseId, exerciseId),
        eq(workoutSets.weightKg, weightKg),
      ),
    );
  return row?.maxReps ?? null;
}

export type GetExerciseHistoryInput = {
  userId: number;
  exercise: string;
  weightKg?: number;
  limit?: number;
};

export type GetExerciseHistoryResult =
  | {
      status: "resolved";
      exerciseName: string;
      entries: {
        performedOn: string;
        weightKg: number | null;
        reps: number;
        setIndex: number;
      }[];
      bestAtWeight?: { weightKg: number; maxReps: number; lastPerformedOn: string };
    }
  | { status: "ambiguous"; candidates: ExerciseRecord[] }
  | { status: "not_found" };

export async function getExerciseHistory(
  db: Db,
  input: GetExerciseHistoryInput,
): Promise<GetExerciseHistoryResult> {
  const resolution = await resolveExercise(db, {
    userId: input.userId,
    query: input.exercise,
  });
  if (resolution.status !== "resolved") return resolution;

  const exercise = resolution.exercise;
  const conditions = [
    eq(workoutSets.userId, input.userId),
    eq(workoutSets.exerciseId, exercise.id),
  ];
  if (input.weightKg !== undefined) {
    conditions.push(eq(workoutSets.weightKg, input.weightKg));
  }

  const entries = await db
    .select({
      performedOn: workoutSets.performedOn,
      weightKg: workoutSets.weightKg,
      reps: workoutSets.reps,
      setIndex: workoutSets.setIndex,
    })
    .from(workoutSets)
    .where(and(...conditions))
    .orderBy(desc(workoutSets.performedOn), desc(workoutSets.setIndex))
    .limit(input.limit ?? 20);

  let bestAtWeight:
    | { weightKg: number; maxReps: number; lastPerformedOn: string }
    | undefined;
  if (input.weightKg !== undefined) {
    const [row] = await db
      .select({
        maxReps: max(workoutSets.reps),
        lastPerformedOn: sql<string>`max(${workoutSets.performedOn})`,
      })
      .from(workoutSets)
      .where(and(...conditions));
    if (row?.maxReps != null) {
      bestAtWeight = {
        weightKg: input.weightKg,
        maxReps: row.maxReps,
        lastPerformedOn: row.lastPerformedOn,
      };
    }
  }

  return { status: "resolved", exerciseName: exercise.name, entries, bestAtWeight };
}

export type GetRecentWorkoutsInput = {
  userId: number;
  days?: number;
  limit?: number;
  now?: Date;
};

export async function getRecentWorkouts(
  db: Db,
  input: GetRecentWorkoutsInput,
) {
  const days = input.days ?? 7;
  const today = todayInJst(input.now ?? new Date());
  const since = new Date(`${today}T00:00:00+09:00`);
  since.setUTCDate(since.getUTCDate() - (days - 1));
  const sinceDate = todayInJst(since);

  const rows = await db
    .select({
      id: workoutSets.id,
      performedOn: workoutSets.performedOn,
      exerciseId: workoutSets.exerciseId,
      weightKg: workoutSets.weightKg,
      reps: workoutSets.reps,
      setIndex: workoutSets.setIndex,
    })
    .from(workoutSets)
    .where(
      and(
        eq(workoutSets.userId, input.userId),
        sql`${workoutSets.performedOn} >= ${sinceDate}`,
      ),
    )
    .orderBy(desc(workoutSets.performedOn), desc(workoutSets.setIndex))
    .limit(input.limit ?? 50);

  const byDay = new Map<string, typeof rows>();
  for (const row of rows) {
    const bucket = byDay.get(row.performedOn) ?? [];
    bucket.push(row);
    byDay.set(row.performedOn, bucket);
  }

  return Array.from(byDay.entries()).map(([performedOn, entries]) => ({
    performedOn,
    entries,
  }));
}

export type DeleteSetInput = { userId: number; setId: number };
export type DeleteSetResult = { status: "deleted" } | { status: "not_found" };

export async function deleteSet(
  db: Db,
  input: DeleteSetInput,
): Promise<DeleteSetResult> {
  const deleted = await db
    .delete(workoutSets)
    .where(
      and(eq(workoutSets.id, input.setId), eq(workoutSets.userId, input.userId)),
    )
    .returning({ id: workoutSets.id });
  return deleted.length > 0 ? { status: "deleted" } : { status: "not_found" };
}

export type GetLastValueInput = { userId: number; exercise: string };
export type GetLastValueResult =
  | {
      status: "resolved";
      exerciseName: string;
      lastValue: { weightKg: number | null; reps: number; performedOn: string } | null;
    }
  | { status: "ambiguous"; candidates: ExerciseRecord[] }
  | { status: "not_found" };

export async function getLastValue(
  db: Db,
  input: GetLastValueInput,
): Promise<GetLastValueResult> {
  const resolution = await resolveExercise(db, {
    userId: input.userId,
    query: input.exercise,
  });
  if (resolution.status !== "resolved") return resolution;

  const exercise = resolution.exercise;
  const [row] = await db
    .select({
      weightKg: workoutSets.weightKg,
      reps: workoutSets.reps,
      performedOn: workoutSets.performedOn,
    })
    .from(workoutSets)
    .where(
      and(
        eq(workoutSets.userId, input.userId),
        eq(workoutSets.exerciseId, exercise.id),
      ),
    )
    .orderBy(desc(workoutSets.performedOn), desc(workoutSets.setIndex))
    .limit(1);

  return { status: "resolved", exerciseName: exercise.name, lastValue: row ?? null };
}
