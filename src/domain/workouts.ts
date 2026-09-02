import { and, desc, eq, isNull, max, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/client";
import { workoutSets, type Measure } from "../db/schema";
import { resolveExercise, getExercisesByIds, type ExerciseRecord } from "./exercises";
import { todayInJst } from "./date";

// weight_kg is NULL for bodyweight exercises (docs/design.md §5.1) and never 0 — SQL `= NULL`
// is always false, so callers must branch through this helper instead of `eq(weightKg, ...)`.
function weightCondition(weightKg: number | null): SQL {
  return weightKg === null ? isNull(workoutSets.weightKg) : eq(workoutSets.weightKg, weightKg);
}

// A negative weight_kg is the assist weight of an assisted machine (-20 = 20kg of assistance,
// docs/design.md §5.1). It only means anything on an exercise you'd otherwise do at bodyweight,
// so "ベンチプレス -20kg" must be rejected rather than stored as a nonsense record.
function assistWeightAllowed(exercise: ExerciseRecord, weightKg: number | null): boolean {
  return weightKg === null || weightKg >= 0 || exercise.equipment === "bodyweight";
}

// The column a self-best is computed over: reps for a normal exercise, seconds for a timed one
// (docs/design.md §5.2).
function bestColumn(measure: Measure) {
  return measure === "duration" ? workoutSets.durationSec : workoutSets.reps;
}

function expandPerSet(value: number | number[], sets: number | undefined): number[] {
  return Array.isArray(value) ? value : Array.from({ length: sets ?? 1 }, () => value);
}

export type LogSetsInput = {
  userId: number;
  exercise: string;
  weightKg: number | null;
  // Exactly one of reps / durationSec, matching the resolved exercise's measure. Both boundary
  // schemas reject "both" and "neither"; whether the given one is the right one for this
  // exercise can only be known after resolution, so it is checked here (docs/design.md §5.2).
  reps?: number | number[];
  durationSec?: number | number[];
  sets?: number;
  performedOn?: string;
  now?: Date;
};

// The self-best for the set just logged, over the "same exercise × same weight" population.
// `measure` tells the caller whether `value` is reps or seconds.
export type BestValue = { measure: Measure; value: number; isNewBest: boolean };

export type LogSetsResult =
  | {
      status: "logged";
      exerciseName: string;
      setsInserted: number;
      best: BestValue;
    }
  | { status: "ambiguous"; candidates: ExerciseRecord[] }
  | { status: "not_found" }
  | SetValueError;

// The two rejections that depend on the resolved exercise, so neither can be caught by a request
// schema. Shared by logSets() and updateSet(), and mapped to 400 / isError at both boundaries.
export type SetValueError =
  | { status: "weight_not_allowed"; exerciseName: string }
  | { status: "measure_mismatch"; exerciseName: string; measure: Measure };

export function describeSetValueError(error: SetValueError): string {
  if (error.status === "weight_not_allowed") {
    return `negative weight_kg (assist weight) is only allowed for bodyweight exercises: ${error.exerciseName}`;
  }
  return error.measure === "duration"
    ? `${error.exerciseName} is measured in seconds: pass duration_sec (not reps)`
    : `${error.exerciseName} is measured in reps: pass reps (not duration_sec)`;
}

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
  if (!assistWeightAllowed(exercise, input.weightKg)) {
    return { status: "weight_not_allowed", exerciseName: exercise.name };
  }

  const isDuration = exercise.measure === "duration";
  // One check covers "gave reps to a timed exercise", "gave duration_sec to a reps exercise",
  // "gave both" and "gave neither".
  const measuredValue = isDuration ? input.durationSec : input.reps;
  const wrongValue = isDuration ? input.reps : input.durationSec;
  if (measuredValue === undefined || wrongValue !== undefined) {
    return {
      status: "measure_mismatch",
      exerciseName: exercise.name,
      measure: exercise.measure,
    };
  }

  const performedOn = input.performedOn ?? todayInJst(input.now ?? new Date());
  const valuePerSet = expandPerSet(measuredValue, input.sets);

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

  const previousBest = await bestValueAtWeight(db, {
    userId: input.userId,
    exerciseId: exercise.id,
    weightKg: input.weightKg,
    measure: exercise.measure,
  });

  await db.insert(workoutSets).values(
    valuePerSet.map((value, i) => ({
      userId: input.userId,
      exerciseId: exercise.id,
      performedOn,
      weightKg: input.weightKg,
      // A timed set is "one hold", so reps is fixed at 1 rather than made nullable.
      reps: isDuration ? 1 : value,
      durationSec: isDuration ? value : null,
      setIndex: startIndex + i,
    })),
  );

  const newBest = Math.max(previousBest ?? 0, ...valuePerSet);

  return {
    status: "logged",
    exerciseName: exercise.name,
    setsInserted: valuePerSet.length,
    best: {
      measure: exercise.measure,
      value: newBest,
      isNewBest: previousBest === null || newBest > previousBest,
    },
  };
}

async function bestValueAtWeight(
  db: Db,
  {
    userId,
    exerciseId,
    weightKg,
    measure,
  }: { userId: number; exerciseId: number; weightKg: number | null; measure: Measure },
): Promise<number | null> {
  const [row] = await db
    .select({ best: max(bestColumn(measure)) })
    .from(workoutSets)
    .where(
      and(
        eq(workoutSets.userId, userId),
        eq(workoutSets.exerciseId, exerciseId),
        weightCondition(weightKg),
      ),
    );
  return row?.best ?? null;
}

export type GetExerciseHistoryInput = {
  userId: number;
  exercise: string;
  // undefined = every record (bodyweight included); null = bodyweight-only (weight_kg IS NULL);
  // number = that exact weight. See docs/design.md §6 and the /api/exercises/history API shape.
  weightKg?: number | null;
  limit?: number;
};

// The self-best over one "same exercise × same weight" population. `best` is reps or seconds
// depending on `measure` (docs/design.md §5.2), matching the shape logSets() returns.
export type BestAtWeight = {
  weightKg: number | null;
  measure: Measure;
  best: number;
  lastPerformedOn: string;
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
        durationSec: number | null;
        setIndex: number;
      }[];
      bestAtWeight?: BestAtWeight;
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
      durationSec: workoutSets.durationSec,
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

  let bestAtWeight: BestAtWeight | undefined;
  if (effectiveWeightKg !== undefined) {
    const [row] = await db
      .select({
        best: max(bestColumn(exercise.measure)),
        lastPerformedOn: sql<string>`max(${workoutSets.performedOn})`,
      })
      .from(workoutSets)
      .where(and(...baseConditions, weightCondition(effectiveWeightKg)));
    if (row?.best != null) {
      bestAtWeight = {
        weightKg: effectiveWeightKg,
        measure: exercise.measure,
        best: row.best,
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
      durationSec: workoutSets.durationSec,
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

// Latest performed_on for a (user, exercise) pair, or null if nothing is logged yet. Used as the
// default "which day" when a set is targeted by exercise name instead of set_id (docs/design.md
// §6, FUJ-684).
async function latestPerformedOnFor(
  db: Db,
  userId: number,
  exerciseId: number,
): Promise<string | null> {
  const [row] = await db
    .select({ maxPerformedOn: sql<string | null>`max(${workoutSets.performedOn})` })
    .from(workoutSets)
    .where(and(eq(workoutSets.userId, userId), eq(workoutSets.exerciseId, exerciseId)));
  return row?.maxPerformedOn ?? null;
}

// The one set within a (user, exercise, day) group to act on: the given set_index, or the last
// set of the day when set_index is omitted (docs/design.md §6, FUJ-684).
async function findSetInGroup(
  db: Db,
  userId: number,
  exerciseId: number,
  performedOn: string,
  setIndex: number | undefined,
) {
  const conditions = [
    eq(workoutSets.userId, userId),
    eq(workoutSets.exerciseId, exerciseId),
    eq(workoutSets.performedOn, performedOn),
  ];
  if (setIndex !== undefined) {
    const [row] = await db
      .select()
      .from(workoutSets)
      .where(and(...conditions, eq(workoutSets.setIndex, setIndex)));
    return row;
  }
  const [row] = await db
    .select()
    .from(workoutSets)
    .where(and(...conditions))
    .orderBy(desc(workoutSets.setIndex))
    .limit(1);
  return row;
}

export type DeleteSetInput = {
  userId: number;
  setId?: number;
  // Fuzzy targeting, used only when setId is omitted (docs/design.md §6, FUJ-684): exercise is
  // resolved via the normal 5-tier resolveExercise(). performedOn defaults to the exercise's
  // latest logged day; setIndex defaults to the last set of that day.
  exercise?: string;
  performedOn?: string;
  setIndex?: number;
  // "set" (default) deletes the single targeted set; "day" deletes every set logged for that
  // exercise on that day. Ignored when setId is given, since a set_id already pins one row.
  scope?: "set" | "day";
};

type DeletedSetInfo = {
  setId: number;
  weightKg: number | null;
  reps: number;
  durationSec: number | null;
  setIndex: number;
};

export type DeleteSetResult =
  | ({
      status: "deleted";
      scope: "set";
      exerciseName: string;
      performedOn: string;
    } & DeletedSetInfo)
  | {
      status: "deleted";
      scope: "day";
      exerciseName: string;
      performedOn: string;
      deletedCount: number;
      sets: DeletedSetInfo[];
    }
  | { status: "not_found" }
  | { status: "ambiguous"; candidates: ExerciseRecord[] };

export async function deleteSet(
  db: Db,
  input: DeleteSetInput,
): Promise<DeleteSetResult> {
  if (input.setId !== undefined) {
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
      scope: "set",
      setId: deleted.id,
      exerciseName: exercise?.name ?? "",
      weightKg: deleted.weightKg,
      reps: deleted.reps,
      durationSec: deleted.durationSec,
      performedOn: deleted.performedOn,
      setIndex: deleted.setIndex,
    };
  }

  if (input.exercise === undefined) return { status: "not_found" };

  const resolution = await resolveExercise(db, { userId: input.userId, query: input.exercise });
  if (resolution.status !== "resolved") return resolution;
  const exercise = resolution.exercise;

  const performedOn = input.performedOn ?? (await latestPerformedOnFor(db, input.userId, exercise.id));
  if (performedOn === null) return { status: "not_found" };

  if (input.scope === "day") {
    const deletedRows = await db
      .delete(workoutSets)
      .where(
        and(
          eq(workoutSets.userId, input.userId),
          eq(workoutSets.exerciseId, exercise.id),
          eq(workoutSets.performedOn, performedOn),
        ),
      )
      .returning();
    if (deletedRows.length === 0) return { status: "not_found" };

    return {
      status: "deleted",
      scope: "day",
      exerciseName: exercise.name,
      performedOn,
      deletedCount: deletedRows.length,
      sets: deletedRows
        .slice()
        .sort((a, b) => a.setIndex - b.setIndex)
        .map((r) => ({
          setId: r.id,
          weightKg: r.weightKg,
          reps: r.reps,
          durationSec: r.durationSec,
          setIndex: r.setIndex,
        })),
    };
  }

  const target = await findSetInGroup(db, input.userId, exercise.id, performedOn, input.setIndex);
  if (!target) return { status: "not_found" };

  const [deleted] = await db
    .delete(workoutSets)
    .where(and(eq(workoutSets.id, target.id), eq(workoutSets.userId, input.userId)))
    .returning();
  if (!deleted) return { status: "not_found" };

  return {
    status: "deleted",
    scope: "set",
    setId: deleted.id,
    exerciseName: exercise.name,
    weightKg: deleted.weightKg,
    reps: deleted.reps,
    durationSec: deleted.durationSec,
    performedOn: deleted.performedOn,
    setIndex: deleted.setIndex,
  };
}

export type UpdateSetInput = {
  userId: number;
  setId?: number;
  // Fuzzy targeting, used only when setId is omitted (docs/design.md §6, FUJ-684): resolved via
  // the normal 5-tier resolveExercise(). Named target_exercise (not exercise) at every boundary
  // because `exercise` below already means "change to this exercise" — the two would otherwise
  // collide on the same call. performedOn/setIndex are reused for locating in this path (default:
  // latest logged day / last set of that day) and are NOT also applied as new values — there is
  // no way to both locate by day and move to a different day without a setId in the same call.
  targetExercise?: string;
  setIndex?: number;
  // Presence of this key (not just its value) matters: omit it entirely to leave weight_kg
  // unchanged, pass weightKg: null to explicitly switch the set to bodyweight. Callers must
  // build this object conditionally (`"weightKg" in input` at the call site) rather than
  // always assigning `weightKg: args.weight_kg`, or "omitted" and "null" become indistinguishable.
  weightKg?: number | null;
  reps?: number;
  // Only valid on an exercise whose measure is "duration"; omit to leave it unchanged. Not
  // nullable: a timed set always has a duration, so there is nothing to clear (docs/design.md §5.2).
  durationSec?: number;
  performedOn?: string;
  exercise?: string;
};

export type UpdateSetResult =
  | {
      status: "updated";
      setId: number;
      exerciseName: string;
      weightKg: number | null;
      reps: number;
      durationSec: number | null;
      performedOn: string;
      setIndex: number;
    }
  | { status: "not_found" }
  | { status: "no_fields" }
  | { status: "exercise_not_found" }
  | SetValueError
  | { status: "ambiguous"; candidates: ExerciseRecord[] };

export async function updateSet(
  db: Db,
  input: UpdateSetInput,
): Promise<UpdateSetResult> {
  const usingTarget = input.setId === undefined;
  const hasWeightKg = "weightKg" in input;
  const hasChangeFields =
    hasWeightKg ||
    input.reps !== undefined ||
    input.durationSec !== undefined ||
    input.exercise !== undefined ||
    (!usingTarget && input.performedOn !== undefined);
  if (!hasChangeFields) return { status: "no_fields" };

  let existing;
  if (!usingTarget) {
    const [row] = await db
      .select()
      .from(workoutSets)
      .where(and(eq(workoutSets.id, input.setId!), eq(workoutSets.userId, input.userId)));
    if (!row) return { status: "not_found" };
    existing = row;
  } else {
    if (input.targetExercise === undefined) return { status: "not_found" };
    const targetResolution = await resolveExercise(db, {
      userId: input.userId,
      query: input.targetExercise,
    });
    if (targetResolution.status === "ambiguous") return targetResolution;
    if (targetResolution.status === "not_found") return { status: "not_found" };
    const targetExerciseId = targetResolution.exercise.id;

    const performedOnForLocate =
      input.performedOn ?? (await latestPerformedOnFor(db, input.userId, targetExerciseId));
    if (performedOnForLocate === null) return { status: "not_found" };

    const row = await findSetInGroup(
      db,
      input.userId,
      targetExerciseId,
      performedOnForLocate,
      input.setIndex,
    );
    if (!row) return { status: "not_found" };
    existing = row;
  }

  // The set's exercise AFTER the update — its measure and equipment are what the new values are
  // validated against, so a set moved to プランク needs duration_sec and one moved to ベンチプレス
  // cannot keep one.
  let exerciseRecord: ExerciseRecord | undefined;
  if (input.exercise !== undefined) {
    const resolution = await resolveExercise(db, {
      userId: input.userId,
      query: input.exercise,
    });
    if (resolution.status === "not_found") return { status: "exercise_not_found" };
    if (resolution.status === "ambiguous") return resolution;
    exerciseRecord = resolution.exercise;
  } else {
    [exerciseRecord] = await getExercisesByIds(db, [existing.exerciseId]);
  }
  const exerciseId = exerciseRecord?.id ?? existing.exerciseId;
  const exerciseName = exerciseRecord?.name ?? "";
  const measure: Measure = exerciseRecord?.measure ?? "reps";

  const performedOn = input.performedOn ?? existing.performedOn;
  const weightKg = hasWeightKg ? (input.weightKg ?? null) : existing.weightKg;

  if (
    exerciseRecord !== undefined &&
    !assistWeightAllowed(exerciseRecord, weightKg)
  ) {
    return { status: "weight_not_allowed", exerciseName };
  }

  // reps is the measured value for a "reps" exercise and fixed at 1 for a timed one, so each
  // measure accepts exactly one of the two fields (docs/design.md §5.2).
  let reps: number;
  let durationSec: number | null;
  if (measure === "duration") {
    if (input.reps !== undefined) {
      return { status: "measure_mismatch", exerciseName, measure };
    }
    durationSec = input.durationSec ?? existing.durationSec;
    // Moving a reps set onto a timed exercise without supplying one leaves nothing to record.
    if (durationSec === null) {
      return { status: "measure_mismatch", exerciseName, measure };
    }
    reps = 1;
  } else {
    if (input.durationSec !== undefined) {
      return { status: "measure_mismatch", exerciseName, measure };
    }
    reps = input.reps ?? existing.reps;
    durationSec = null;
  }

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
    .set({ exerciseId, performedOn, weightKg, reps, durationSec, setIndex })
    .where(and(eq(workoutSets.id, existing.id), eq(workoutSets.userId, input.userId)));

  return {
    status: "updated",
    setId: existing.id,
    exerciseName,
    weightKg,
    reps,
    durationSec,
    performedOn,
    setIndex,
  };
}

export type GetLastValueInput = { userId: number; exercise: string };
export type GetLastValueResult =
  | {
      status: "resolved";
      exerciseName: string;
      lastValue: {
        weightKg: number | null;
        reps: number;
        durationSec: number | null;
        performedOn: string;
      } | null;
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
      durationSec: workoutSets.durationSec,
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
