import { z } from "zod";
import type { AuthInfo, CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { Db } from "../db/client";
import {
  logSets,
  getExerciseHistory,
  getRecentWorkouts,
  deleteSet,
  updateSet,
  type UpdateSetInput,
} from "../domain/workouts";
import { listExercises, createUserExercise, deleteUserExercise } from "../domain/exercises";
import { attachExerciseNames, serializeExercise } from "../api/serialize";
import type { SupportedScope } from "../env";
import {
  durationSecSchema,
  exerciseNameSchema,
  nullableWeightKgSchema,
  performedOnSchema,
  repsSchema,
  setsCountSchema,
  weightKgSchema,
} from "../schemas";

export const logSetsInputSchema = z
  .object({
    exercise: exerciseNameSchema,
    // Omit (or pass null) to record a bodyweight set — weight_kg is stored as NULL, never 0
    // (docs/design.md §5.1). A negative value is an assist weight, only allowed when the
    // exercise's equipment is "bodyweight" (docs/design.md §5.1).
    weight_kg: nullableWeightKgSchema,
    // Exactly one of reps/duration_sec is required, matching the exercise's measure
    // ("reps" | "duration", docs/design.md §5.2).
    reps: repsSchema.optional(),
    duration_sec: durationSecSchema.optional(),
    sets: setsCountSchema,
    performed_on: performedOnSchema,
  })
  .refine((v) => (v.reps !== undefined) !== (v.duration_sec !== undefined), {
    message: "exactly one of reps or duration_sec is required",
  });

export const getExerciseHistoryInputSchema = z.object({
  exercise: exerciseNameSchema,
  weight_kg: weightKgSchema.optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

export const getRecentWorkoutsInputSchema = z.object({
  days: z.number().int().min(1).max(90).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
});

export const listExercisesInputSchema = z.object({
  query: z.string().min(1).optional(),
});

export const createExerciseInputSchema = z.object({
  name: exerciseNameSchema,
  body_part: z.string().min(1),
  aliases: z.array(z.string().min(1)).optional(),
  // e.g. "bodyweight" for a bodyweight exercise (docs/design.md §5.1).
  equipment: z.string().min(1).optional(),
  // "reps" (default) or "duration" for a time-measured exercise (docs/design.md §5.2).
  measure: z.enum(["reps", "duration"]).optional(),
});

export const deleteExerciseInputSchema = z
  .object({
    exercise: z.string().min(1).optional(),
    exercise_id: z.number().int().optional(),
    force: z.boolean().optional(),
  })
  .refine((v) => v.exercise !== undefined || v.exercise_id !== undefined, {
    message: "either exercise or exercise_id is required",
  });

export const updateSetInputSchema = z
  .object({
    set_id: z.number().int().optional(),
    // Fuzzy targeting used when set_id is omitted (docs/design.md §6). Named target_exercise,
    // not exercise, because `exercise` below already means "change to this exercise".
    target_exercise: exerciseNameSchema.optional(),
    // Only meaningful when set_id is omitted: which set of that day to target. Defaults to the
    // last set of the day.
    set_index: z.number().int().min(1).optional(),
    // Omit to leave weight unchanged; pass null to switch to bodyweight (docs/design.md §5.1).
    weight_kg: nullableWeightKgSchema,
    reps: z.number().int().min(1).optional(),
    // Same "presence, not value" convention as weight_kg (omit = unchanged). Mutually
    // exclusive with reps — a set is measured in one or the other (docs/design.md §5.2).
    duration_sec: z.number().int().min(1).optional(),
    // Only applied as a new value when set_id is given. When targeting by target_exercise
    // instead, this locates which day to target (defaults to the exercise's latest logged day)
    // and cannot also be used to move the set to a different day in the same call.
    performed_on: performedOnSchema,
    exercise: exerciseNameSchema.optional(),
  })
  .refine((v) => v.set_id !== undefined || v.target_exercise !== undefined, {
    message: "either set_id or target_exercise is required",
  })
  .refine((v) => v.reps === undefined || v.duration_sec === undefined, {
    message: "reps and duration_sec cannot both be set",
  });

export const deleteSetInputSchema = z
  .object({
    set_id: z.number().int().optional(),
    // Fuzzy targeting used when set_id is omitted (docs/design.md §6): exercise is resolved via
    // the normal 5-tier resolution. performed_on defaults to the exercise's latest logged day;
    // set_index defaults to the last set of that day.
    exercise: exerciseNameSchema.optional(),
    performed_on: performedOnSchema,
    set_index: z.number().int().min(1).optional(),
    // "set" (default) deletes only the targeted set; "day" deletes every set logged for that
    // exercise on that day. Ignored when set_id is given.
    scope: z.enum(["set", "day"]).optional(),
  })
  .refine((v) => v.set_id !== undefined || v.exercise !== undefined, {
    message: "either set_id or exercise is required",
  });

function textResult(payload: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
  };
}

function errorResult(message: string): CallToolResult {
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

// Names the field to retry with, so an LLM caller can self-correct without another round trip.
function measureMismatchResult(measure: "reps" | "duration"): CallToolResult {
  const field = measure === "duration" ? "duration_sec" : "reps";
  return errorResult(`this exercise is measured by ${measure} — pass ${field} instead of the other one`);
}

function requireScope(
  authInfo: AuthInfo | undefined,
  scope: SupportedScope,
): CallToolResult | undefined {
  if (!authInfo?.scopes?.includes(scope)) {
    return errorResult(
      `insufficient_scope: this tool requires the "${scope}" scope`,
    );
  }
  return undefined;
}

function requireUserId(authInfo: AuthInfo | undefined): number | CallToolResult {
  const userId = authInfo?.extra?.userId;
  if (typeof userId !== "number") {
    return errorResult("unauthorized: no authenticated user on this request");
  }
  return userId;
}

export function registerTools(server: McpServer, db: Db, authInfo: AuthInfo | undefined) {
  server.registerTool(
    "log_sets",
    {
      title: "Log workout sets",
      description:
        "Records one or more sets of an exercise for the authenticated user. Pass reps for a " +
        "normal exercise, or duration_sec for a time-measured exercise (e.g. plank, running) — " +
        "exactly one of the two is required, and it must match the exercise's measure. weight_kg " +
        "is the load in kg; a negative weight_kg (e.g. -20) records an assist weight (e.g. 20kg " +
        "of assistance on an assisted pull-up machine) and is only allowed for a bodyweight " +
        "exercise.",
      inputSchema: logSetsInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:write");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const result = await logSets(db, {
        userId,
        exercise: args.exercise,
        weightKg: args.weight_kg ?? null,
        reps: args.reps,
        durationSec: args.duration_sec,
        sets: args.sets,
        performedOn: args.performed_on,
      });

      if (result.status === "not_found") {
        return errorResult(`exercise not found: ${args.exercise}`);
      }
      if (result.status === "weight_not_allowed") {
        return errorResult("negative weight_kg is only allowed for bodyweight exercises");
      }
      if (result.status === "measure_mismatch") {
        return measureMismatchResult(result.measure);
      }
      if (result.status === "ambiguous") {
        return textResult({
          status: "ambiguous",
          candidates: result.candidates.map((c) => c.name),
        });
      }
      return textResult({
        status: "logged",
        exerciseName: result.exerciseName,
        setsInserted: result.setsInserted,
        best: result.best,
      });
    },
  );

  server.registerTool(
    "get_exercise_history",
    {
      title: "Get exercise history",
      description:
        "Returns recent sets logged for an exercise, optionally filtered to a specific weight. Returns up to `limit` sets (default 100, max 500) — roughly a month of training.",
      inputSchema: getExerciseHistoryInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:read");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const result = await getExerciseHistory(db, {
        userId,
        exercise: args.exercise,
        weightKg: args.weight_kg,
        limit: args.limit,
      });

      if (result.status === "not_found") {
        return errorResult(`exercise not found: ${args.exercise}`);
      }
      if (result.status === "ambiguous") {
        return textResult({
          status: "ambiguous",
          candidates: result.candidates.map((c) => c.name),
        });
      }
      return textResult({
        status: "resolved",
        exerciseName: result.exerciseName,
        entries: result.entries,
        bestAtWeight: result.bestAtWeight,
      });
    },
  );

  server.registerTool(
    "get_recent_workouts",
    {
      title: "Get recent workouts",
      description:
        "Returns the sets logged over the last N days (default 30, max 90), grouped by day, up to `limit` sets (default 500, max 1000).",
      inputSchema: getRecentWorkoutsInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:read");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const days = await getRecentWorkouts(db, {
        userId,
        days: args.days,
        limit: args.limit,
      });
      return textResult({ days: await attachExerciseNames(db, days) });
    },
  );

  server.registerTool(
    "list_exercises",
    {
      title: "List exercises",
      description:
        "Lists exercises visible to the authenticated user, optionally filtered by a name/alias query.",
      inputSchema: listExercisesInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:read");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const exercises = await listExercises(db, { userId, query: args.query });
      return textResult({ exercises: exercises.map(serializeExercise) });
    },
  );

  server.registerTool(
    "create_exercise",
    {
      title: "Create exercise",
      description:
        "Adds a new exercise (name, body part, optional aliases/equipment/measure) to the " +
        "authenticated user's exercise list. Present the exercise details to the user for " +
        "confirmation before calling this tool. Pass equipment: \"bodyweight\" for a bodyweight " +
        "exercise. Pass measure: \"duration\" for a time-measured exercise (e.g. plank, " +
        "running) — defaults to \"reps\".",
      inputSchema: createExerciseInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:write");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const result = await createUserExercise(db, {
        userId,
        name: args.name,
        bodyPart: args.body_part,
        aliases: args.aliases,
        equipment: args.equipment,
        measure: args.measure,
      });

      if (result.status === "duplicate") {
        return textResult({ status: "duplicate", exercise: serializeExercise(result.existing) });
      }
      return textResult({ status: "created", exercise: serializeExercise(result.exercise) });
    },
  );

  server.registerTool(
    "delete_exercise",
    {
      title: "Delete exercise",
      description:
        "Deletes a user-added exercise by name/alias (resolved the same way as log_sets — " +
        "exact match, then prefix/substring fallback) or by id (from list_exercises). If the " +
        "name matches more than one exercise, nothing is deleted and candidates are returned " +
        "instead. Preset exercises and other users' exercises cannot be deleted. By default " +
        "refuses to delete an exercise that has logged sets — pass force: true to delete those " +
        "sets too. Present the exact exercise (and, if it has sets, the record count) to the " +
        "user for confirmation before calling this tool, especially with force: true.",
      inputSchema: deleteExerciseInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:write");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const result = await deleteUserExercise(db, {
        userId,
        exercise: args.exercise,
        exerciseId: args.exercise_id,
        force: args.force,
      });

      if (result.status === "not_found") {
        return errorResult(`exercise not found: ${args.exercise ?? args.exercise_id}`);
      }
      if (result.status === "ambiguous") {
        return textResult({
          status: "ambiguous",
          candidates: result.candidates.map(serializeExercise),
        });
      }
      if (result.status === "preset_not_deletable") {
        return textResult({
          status: "preset_not_deletable",
          exercise: serializeExercise(result.exercise),
        });
      }
      if (result.status === "has_sets") {
        return textResult({
          status: "has_sets",
          exercise: serializeExercise(result.exercise),
          setsCount: result.setsCount,
        });
      }
      return textResult({
        status: "deleted",
        exercise: serializeExercise(result.exercise),
        deletedSets: result.deletedSets,
      });
    },
  );

  server.registerTool(
    "update_set",
    {
      title: "Update a logged set",
      description:
        "Edits a previously logged set (weight, reps, date, and/or exercise). Target it either " +
        "by set_id (from a read tool's history entries) or by target_exercise (name/alias, " +
        "resolved the same way as log_sets) with optional performed_on (default: that " +
        "exercise's latest logged day) and set_index (default: the last set of that day). If " +
        "target_exercise matches more than one exercise, nothing is changed and candidates are " +
        "returned instead. Omit a field to leave it unchanged; pass weight_kg: null explicitly " +
        "to change the set to bodyweight. `exercise` changes the set to a different exercise — " +
        "it is separate from target_exercise, which only locates the set to edit. reps and " +
        "duration_sec follow the same omit-to-leave-unchanged convention and are mutually " +
        "exclusive. Present the resolved set and the intended change to the user for " +
        "confirmation before calling this tool.",
      inputSchema: updateSetInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:write");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const input: UpdateSetInput = {
        userId,
        setId: args.set_id,
        targetExercise: args.target_exercise,
        setIndex: args.set_index,
        reps: args.reps,
        durationSec: args.duration_sec,
        performedOn: args.performed_on,
        exercise: args.exercise,
      };
      // Presence, not value, distinguishes "leave weight unchanged" from "set to bodyweight" —
      // see the UpdateSetInput.weightKg comment in src/domain/workouts.ts.
      if ("weight_kg" in args) {
        input.weightKg = args.weight_kg ?? null;
      }

      const result = await updateSet(db, input);

      if (result.status === "not_found") {
        return errorResult(`set not found: ${args.set_id ?? args.target_exercise}`);
      }
      if (result.status === "no_fields") {
        return errorResult(
          "no fields to update: pass at least one of weight_kg, reps, duration_sec, performed_on, exercise",
        );
      }
      if (result.status === "exercise_not_found") {
        return errorResult(`exercise not found: ${args.exercise}`);
      }
      if (result.status === "weight_not_allowed") {
        return errorResult("negative weight_kg is only allowed for bodyweight exercises");
      }
      if (result.status === "measure_mismatch") {
        return measureMismatchResult(result.measure);
      }
      if (result.status === "ambiguous") {
        return textResult({
          status: "ambiguous",
          candidates: result.candidates.map((c) => c.name),
        });
      }
      return textResult({
        status: "updated",
        setId: result.setId,
        exerciseName: result.exerciseName,
        weightKg: result.weightKg,
        reps: result.reps,
        durationSec: result.durationSec,
        performedOn: result.performedOn,
        setIndex: result.setIndex,
      });
    },
  );

  server.registerTool(
    "delete_set",
    {
      title: "Delete a logged set",
      description:
        "Deletes a logged set. Target it either by set_id (from a read tool's history entries) " +
        "or by exercise (name/alias, resolved the same way as log_sets) with optional " +
        "performed_on (default: that exercise's latest logged day) and set_index (default: the " +
        "last set of that day). If exercise matches more than one exercise, nothing is deleted " +
        "and candidates are returned instead. Only the authenticated user's own sets can be " +
        "deleted. scope controls how much is deleted when targeting by exercise: \"set\" " +
        "(default) deletes only the targeted set; \"day\" deletes every set logged for that " +
        "exercise on that day. When it's unclear whether the user wants one set or the whole " +
        "day deleted, ask them (and confirm exactly what will be deleted, including the day's " +
        "full set list for scope: \"day\") before calling this tool.",
      inputSchema: deleteSetInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:write");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const result = await deleteSet(db, {
        userId,
        setId: args.set_id,
        exercise: args.exercise,
        performedOn: args.performed_on,
        setIndex: args.set_index,
        scope: args.scope,
      });
      if (result.status === "not_found") {
        return errorResult(`set not found: ${args.set_id ?? args.exercise}`);
      }
      if (result.status === "ambiguous") {
        return textResult({
          status: "ambiguous",
          candidates: result.candidates.map((c) => c.name),
        });
      }
      if (result.scope === "day") {
        return textResult({
          status: "deleted",
          scope: "day",
          exerciseName: result.exerciseName,
          performedOn: result.performedOn,
          deletedCount: result.deletedCount,
          sets: result.sets,
        });
      }
      return textResult({
        status: "deleted",
        scope: "set",
        setId: result.setId,
        exerciseName: result.exerciseName,
        weightKg: result.weightKg,
        reps: result.reps,
        durationSec: result.durationSec,
        performedOn: result.performedOn,
        setIndex: result.setIndex,
      });
    },
  );
}
