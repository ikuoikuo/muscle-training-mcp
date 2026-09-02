import { Hono } from "hono";
import type { Context } from "hono";
import type { Env } from "../env";
import type { Measure } from "../db/schema";
import { createDb } from "../db/client";
import { listExercises, createUserExercise, type ExerciseRecord } from "../domain/exercises";
import {
  getExerciseHistory,
  getLastValue,
  type GetExerciseHistoryResult,
  type GetLastValueResult,
} from "../domain/workouts";
import { requireSession, type SessionUser } from "./middleware";
import { serializeExercise } from "./serialize";
import { exerciseHistoryLimitSchema, weightKgQueryParamSchema } from "../schemas";

type Bindings = { Bindings: Env; Variables: { user: SessionUser } };

function ambiguousResponse(c: Context<Bindings>, candidates: ExerciseRecord[]) {
  return c.json({ status: "ambiguous", candidates: candidates.map(serializeExercise) }, 409);
}

export function createExercisesApp() {
  const app = new Hono<Bindings>();
  app.use("*", requireSession);

  app.get("/", async (c) => {
    const userId = c.get("user").userId;
    const query = c.req.query("query") || undefined;
    const result = await listExercises(createDb(c.env.DB), { userId, query });
    return c.json({ exercises: result.map(serializeExercise) });
  });

  app.post("/", async (c) => {
    const userId = c.get("user").userId;
    const body = await c.req.json<{
      name?: string;
      bodyPart?: string;
      aliases?: string[];
      equipment?: string;
      measure?: Measure;
    }>();
    if (!body.name || !body.bodyPart) {
      return c.json({ error: "name and bodyPart are required" }, 400);
    }
    if (body.measure !== undefined && body.measure !== "reps" && body.measure !== "duration") {
      return c.json({ error: 'measure must be "reps" or "duration"' }, 400);
    }

    const result = await createUserExercise(createDb(c.env.DB), {
      userId,
      name: body.name,
      aliases: body.aliases,
      bodyPart: body.bodyPart,
      equipment: body.equipment,
      measure: body.measure,
    });

    if (result.status === "duplicate") {
      return c.json({ status: "duplicate", exercise: serializeExercise(result.existing) }, 409);
    }
    return c.json({ status: "created", exercise: serializeExercise(result.exercise) }, 201);
  });

  app.get("/history", async (c) => {
    const userId = c.get("user").userId;
    const exercise = c.req.query("exercise");
    if (!exercise) return c.json({ error: "exercise query param is required" }, 400);

    // weight_kg=<number> filters to that weight; weight_kg=bodyweight filters to weight_kg IS
    // NULL; omitted returns every record (bodyweight included). See docs/design.md §6.
    const weightKgParsed = weightKgQueryParamSchema.safeParse(c.req.query("weight_kg"));
    const limitParsed = exerciseHistoryLimitSchema.safeParse(c.req.query("limit"));
    if (!weightKgParsed.success || !limitParsed.success) {
      return c.json({ error: "invalid weight_kg or limit query param" }, 400);
    }
    const weightKg = weightKgParsed.data === "bodyweight" ? null : weightKgParsed.data;
    const result: GetExerciseHistoryResult = await getExerciseHistory(createDb(c.env.DB), {
      userId,
      exercise,
      weightKg,
      limit: limitParsed.data,
    });
    if (result.status === "not_found") return c.json({ status: "not_found" }, 404);
    if (result.status === "ambiguous") return ambiguousResponse(c, result.candidates);
    return c.json(result);
  });

  app.get("/last-value", async (c) => {
    const userId = c.get("user").userId;
    const exercise = c.req.query("exercise");
    if (!exercise) return c.json({ error: "exercise query param is required" }, 400);

    const result: GetLastValueResult = await getLastValue(createDb(c.env.DB), { userId, exercise });
    if (result.status === "not_found") return c.json({ status: "not_found" }, 404);
    if (result.status === "ambiguous") return ambiguousResponse(c, result.candidates);
    return c.json(result);
  });

  return app;
}
