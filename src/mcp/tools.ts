import { z } from "zod";
import type { AuthInfo, CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { Db } from "../db/client";
import {
  logSets,
  getExerciseHistory,
  getRecentWorkouts,
} from "../domain/workouts";
import { listExercises } from "../domain/exercises";
import type { SupportedScope } from "../env";

const repsSchema = z.union([
  z.number().int().min(1),
  z.array(z.number().int().min(1)).min(1),
]);

export const logSetsInputSchema = z.object({
  exercise: z.string().min(1),
  // Omit (or pass null) to record a bodyweight set — weight_kg is stored as NULL, never 0
  // (docs/design.md §5.1).
  weight_kg: z.number().min(0).nullable().optional(),
  reps: repsSchema,
  sets: z.number().int().min(1).optional(),
  performed_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "performed_on must be in YYYY-MM-DD format")
    .optional(),
});

export const getExerciseHistoryInputSchema = z.object({
  exercise: z.string().min(1),
  weight_kg: z.number().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const getRecentWorkoutsInputSchema = z.object({
  days: z.number().int().min(1).max(90).optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

export const listExercisesInputSchema = z.object({
  query: z.string().min(1).optional(),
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
      return textResult({ days });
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
      return textResult({
        exercises: exercises.map((e) => ({
          name: e.name,
          aliases: e.aliases,
          bodyPart: e.bodyPart,
          equipment: e.equipment,
        })),
      });
    },
  );
}
