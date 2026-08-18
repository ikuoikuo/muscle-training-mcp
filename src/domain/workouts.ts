import { and, desc, eq, isNull, max, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/client";
import { workoutSets } from "../db/schema";
import { resolveExercise, getExercisesByIds, type ExerciseRecord } from "./exercises";
import { todayInJst } from "./date";

// weight_kg is NULL for bodyweight exercises (docs/design.md §5.1) and never 0 — SQL `= NULL`
// is always false, so callers must branch through this helper instead of `eq(weightKg, ...)`.
function weightCondition(weightKg: number | null): SQL {
  return weightKg === null ? isNull(workoutSets.weightKg) : eq(workoutSets.weightKg, weightKg);
}

export type LogSetsInput = {
  userId: number;
  exercise: string;
  weightKg: number | null;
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
  }: { userId: number; exerciseId: number; weightKg: number | null },
): Promise<number | null> {
  const [row] = await db
    .select({ maxReps: max(workoutSets.reps) })
    .from(workoutSets)
    .where(
      and(
        eq(workoutSets.userId, userId),
        eq(workoutSets.exerciseId, exerciseId),
        weightCondition(weightKg),
      ),
    );
  return row?.maxReps ?? null;
}

export type GetExerciseHistoryInput = {
  userId: number;
  exercise: string;
  // undefined = every record (bodyweight included); null = bodyweight-only (weight_kg IS NULL);
  // number = that exact weight. See docs/design.md §6 and the /api/exercises/history API shape.
  weightKg?: number | null;
  limit?: number;
};

export type GetExerciseHistoryResult =
  | {
      status: "resolved";
      exerciseName: string;
      entries: {
        id: number;
        performedOn: string;
        weightKg: number | null;
        reps: number;
        setIndex: number;
      }[];
      bestAtWeight?: { weightKg: number | null; maxReps: number; lastPerformedOn: string };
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
  const baseConditions = [
    eq(workoutSets.userId, input.userId),
    eq(workoutSets.exerciseId, exercise.id),
  ];
  // Omitting weight_kg returns every entry, bodyweight (NULL) included (docs/design.md §6).
  const entryConditions =
    input.weightKg !== undefined
      ? [...baseConditions, weightCondition(input.weightKg)]
      : baseConditions;

  const entries = await db
    .select({
      id: workoutSets.id,
      performedOn: workoutSets.performedOn,
      weightKg: workoutSets.weightKg,
      reps: workoutSets.reps,
      setIndex: workoutSets.setIndex,
    })
    .from(workoutSets)
    .where(and(...entryConditions))
    .orderBy(desc(workoutSets.performedOn), desc(workoutSets.setIndex))
    .limit(input.limit ?? 20);

  // Self-best is computed per weight. When weight_kg is given, use it directly. Otherwise it
  // only makes sense for exercises that have no weight variation at all (bodyweight, §5.1) —
  // there the entries are always weight_kg IS NULL, so that's the population to aggregate.
  // For a normal weighted exercise queried without weight_kg, no single weight is implied, so
  // no self-best is computed (unchanged from the pre-bodyweight behaviour).
  const effectiveWeightKg =
    input.weightKg !== undefined
      ? input.weightKg
      : exercise.equipment === "bodyweight"
        ? null
        : undefined;

  let bestAtWeight:
    | { weightKg: number | null; maxReps: number; lastPerformedOn: string }
    | undefined;
  if (effectiveWeightKg !== undefined) {
    const [row] = await db
      .select({
        maxReps: max(workoutSets.reps),
        lastPerformedOn: sql<string>`max(${workoutSets.performedOn})`,
      })
      .from(workoutSets)
      .where(and(...baseConditions, weightCondition(effectiveWeightKg)));
    if (row?.maxReps != null) {
      bestAtWeight = {
        weightKg: effectiveWeightKg,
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
export type DeleteSetResult =
  | {
      status: "deleted";
      exerciseName: string;
      weightKg: number | null;
      reps: number;
      performedOn: string;
    }
  | { status: "not_found" };

export async function deleteSet(
  db: Db,
  input: DeleteSetInput,
): Promise<DeleteSetResult> {
  const [deleted] = await db
    .delete(workoutSets)
    .where(
      and(eq(workoutSets.id, input.setId), eq(workoutSets.userId, input.userId)),
    )
    .returning();
  if (!deleted) return { status: "not_found" };

  const [exercise] = await getExercisesByIds(db, [deleted.exerciseId]);
  return {
    status: "deleted",
    exerciseName: exercise?.name ?? "",
    weightKg: deleted.weightKg,
    reps: deleted.reps,
    performedOn: deleted.performedOn,
  };
}

export type UpdateSetInput = {
  userId: number;
  setId: number;
  // Presence of this key (not just its value) matters: omit it entirely to leave weight_kg
  // unchanged, pass weightKg: null to explicitly switch the set to bodyweight. Callers must
  // build this object conditionally (`"weightKg" in input` at the call site) rather than
  // always assigning `weightKg: args.weight_kg`, or "omitted" and "null" become indistinguishable.
  weightKg?: number | null;
  reps?: number;
  performedOn?: string;
  exercise?: string;
};

export type UpdateSetResult =
  | {
      status: "updated";
      exerciseName: string;
      weightKg: number | null;
      reps: number;
      performedOn: string;
      setIndex: number;
    }
  | { status: "not_found" }
  | { status: "no_fields" }
  | { status: "exercise_not_found" }
  | { status: "ambiguous"; candidates: ExerciseRecord[] };

export async function updateSet(
  db: Db,
  input: UpdateSetInput,
): Promise<UpdateSetResult> {
  const hasWeightKg = "weightKg" in input;
  if (
    !hasWeightKg &&
    input.reps === undefined &&
    input.performedOn === undefined &&
    input.exercise === undefined
  ) {
    return { status: "no_fields" };
  }

  const [existing] = await db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.id, input.setId), eq(workoutSets.userId, input.userId)));
  if (!existing) return { status: "not_found" };

  let exerciseId = existing.exerciseId;
  if (input.exercise !== undefined) {
    const resolution = await resolveExercise(db, {
      userId: input.userId,
      query: input.exercise,
    });
    if (resolution.status === "not_found") return { status: "exercise_not_found" };
    if (resolution.status === "ambiguous") return resolution;
    exerciseId = resolution.exercise.id;
  }

  const performedOn = input.performedOn ?? existing.performedOn;
  const weightKg = hasWeightKg ? (input.weightKg ?? null) : existing.weightKg;
  const reps = input.reps ?? existing.reps;

  // set_index is a per-(user, exercise, day) sequence, so moving a set to a different exercise
  // or day requires re-numbering it to the end of its new group (docs/design.md §5).
  let setIndex = existing.setIndex;
  if (exerciseId !== existing.exerciseId || performedOn !== existing.performedOn) {
    const [{ maxSetIndex }] = await db
      .select({ maxSetIndex: max(workoutSets.setIndex) })
      .from(workoutSets)
      .where(
        and(
          eq(workoutSets.userId, input.userId),
          eq(workoutSets.exerciseId, exerciseId),
          eq(workoutSets.performedOn, performedOn),
        ),
      );
    setIndex = (maxSetIndex ?? 0) + 1;
  }

  await db
    .update(workoutSets)
    .set({ exerciseId, performedOn, weightKg, reps, setIndex })
    .where(and(eq(workoutSets.id, input.setId), eq(workoutSets.userId, input.userId)));

  const [exercise] = await getExercisesByIds(db, [exerciseId]);

  return {
    status: "updated",
    exerciseName: exercise?.name ?? "",
    weightKg,
    reps,
    performedOn,
    setIndex,
  };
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
