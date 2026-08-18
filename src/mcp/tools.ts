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
  exerciseNameSchema,
  nullableWeightKgSchema,
  performedOnSchema,
  repsSchema,
  setsCountSchema,
  weightKgSchema,
} from "../schemas";

export const logSetsInputSchema = z.object({
  exercise: exerciseNameSchema,
  // Omit (or pass null) to record a bodyweight set — weight_kg is stored as NULL, never 0
  // (docs/design.md §5.1).
  weight_kg: nullableWeightKgSchema,
  reps: repsSchema,
  sets: setsCountSchema,
  performed_on: performedOnSchema,
});

export const getExerciseHistoryInputSchema = z.object({
  exercise: exerciseNameSchema,
  weight_kg: weightKgSchema.optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const getRecentWorkoutsInputSchema = z.object({
  days: z.number().int().min(1).max(90).optional(),
  limit: z.number().int().min(1).max(200).optional(),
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

export const updateSetInputSchema = z.object({
  set_id: z.number().int(),
  // Omit to leave weight unchanged; pass null to switch to bodyweight (docs/design.md §5.1).
  weight_kg: nullableWeightKgSchema,
  reps: z.number().int().min(1).optional(),
  performed_on: performedOnSchema,
  exercise: exerciseNameSchema.optional(),
});

export const deleteSetInputSchema = z.object({
  set_id: z.number().int(),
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
        "Records one or more sets of an exercise (weight in kg and reps) for the authenticated user.",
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
        sets: args.sets,
        performedOn: args.performed_on,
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
        status: "logged",
        exerciseName: result.exerciseName,
        setsInserted: result.setsInserted,
        bestReps: result.bestReps,
      });
    },
  );

  server.registerTool(
    "get_exercise_history",
    {
      title: "Get exercise history",
      description:
        "Returns recent sets logged for an exercise, optionally filtered to a specific weight.",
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
        "Returns the sets logged over the last N days (default 7), grouped by day.",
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
        "Adds a new exercise (name, body part, optional aliases/equipment) to the authenticated " +
        "user's exercise list. Present the exercise details to the user for confirmation before " +
        "calling this tool. Pass equipment: \"bodyweight\" for a bodyweight exercise.",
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
        "Deletes a user-added exercise by exact name/alias or by id (from list_exercises). " +
        "Preset exercises and other users' exercises cannot be deleted. By default refuses to " +
        "delete an exercise that has logged sets — pass force: true to delete those sets too. " +
        "Present the exact exercise (and, if it has sets, the record count) to the user for " +
        "confirmation before calling this tool, especially with force: true.",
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
        "Edits a previously logged set (weight, reps, date, and/or exercise) by set_id (from a " +
        "read tool's history entries). Omit a field to leave it unchanged; pass weight_kg: null " +
        "explicitly to change the set to bodyweight. Present the intended change to the user for " +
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
        reps: args.reps,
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
        return errorResult(`set not found: ${args.set_id}`);
      }
      if (result.status === "no_fields") {
        return errorResult(
          "no fields to update: pass at least one of weight_kg, reps, performed_on, exercise",
        );
      }
      if (result.status === "exercise_not_found") {
        return errorResult(`exercise not found: ${args.exercise}`);
      }
      if (result.status === "ambiguous") {
        return textResult({
          status: "ambiguous",
          candidates: result.candidates.map((c) => c.name),
        });
      }
      return textResult({
        status: "updated",
        exerciseName: result.exerciseName,
        weightKg: result.weightKg,
        reps: result.reps,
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
        "Deletes a single logged set by set_id (from a read tool's history entries). Only the " +
        "authenticated user's own sets can be deleted. Present the exact set (exercise, weight, " +
        "reps, date) to the user for confirmation before calling this tool.",
      inputSchema: deleteSetInputSchema,
    },
    async (args) => {
      const scopeError = requireScope(authInfo, "workouts:write");
      if (scopeError) return scopeError;
      const userId = requireUserId(authInfo);
      if (typeof userId !== "number") return userId;

      const result = await deleteSet(db, { userId, setId: args.set_id });
      if (result.status === "not_found") {
        return errorResult(`set not found: ${args.set_id}`);
      }
      return textResult({
        status: "deleted",
        exerciseName: result.exerciseName,
        weightKg: result.weightKg,
        reps: result.reps,
        performedOn: result.performedOn,
      });
    },
  );
}
