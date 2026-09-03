import { Hono } from "hono";
import type { Context } from "hono";
import type { Env } from "../env";
import { createDb } from "../db/client";
import { logSets, deleteSet, updateSet, getRecentWorkouts, type UpdateSetInput } from "../domain/workouts";
import { requireSession, type SessionUser } from "./middleware";
import { attachExerciseNames, serializeExercise } from "./serialize";
import { logSetsBodySchema, performedOnSchema, updateSetBodySchema } from "../schemas";
import type { ExerciseRecord } from "../domain/exercises";

type Bindings = { Bindings: Env; Variables: { user: SessionUser } };

function ambiguousResponse(c: Context<Bindings>, candidates: ExerciseRecord[]) {
  return c.json({ status: "ambiguous", candidates: candidates.map(serializeExercise) }, 409);
}

export function createSetsApp() {
  const app = new Hono<Bindings>();
  app.use("*", requireSession);

  app.post("/", async (c) => {
    const userId = c.get("user").userId;
    const raw = await c.req.json().catch(() => undefined);
    const parsed = logSetsBodySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "invalid request body" }, 400);
    }
    const body = parsed.data;

    const result = await logSets(createDb(c.env.DB), {
      userId,
      exercise: body.exercise,
      weightKg: body.weightKg ?? null,
      reps: body.reps,
      durationSec: body.durationSec,
      sets: body.sets,
      performedOn: body.performedOn,
    });

    if (result.status === "not_found") return c.json({ status: "not_found" }, 404);
    if (result.status === "weight_not_allowed") {
      return c.json({ error: "negative weight_kg is only allowed for bodyweight exercises" }, 400);
    }
    if (result.status === "measure_mismatch") {
      return c.json({ error: `this exercise is measured by ${result.measure}` }, 400);
    }
    if (result.status === "ambiguous") {
      return c.json(
        { status: "ambiguous", candidates: result.candidates.map(serializeExercise) },
        409,
      );
    }
    return c.json(result, 201);
  });

  app.patch("/:id", async (c) => {
    const userId = c.get("user").userId;
    const setId = Number(c.req.param("id"));
    if (!Number.isInteger(setId)) return c.json({ error: "invalid set id" }, 400);

    const raw = await c.req.json().catch(() => undefined);
    const parsed = updateSetBodySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "invalid request body" }, 400);
    }
    const body = parsed.data;

    const input: UpdateSetInput = {
      userId,
      setId,
      reps: body.reps,
      durationSec: body.durationSec,
      performedOn: body.performedOn,
      exercise: body.exercise,
    };
    // Presence, not value, distinguishes "leave weight unchanged" from "set to bodyweight" —
    // see the UpdateSetInput.weightKg comment in src/domain/workouts.ts.
    if ("weightKg" in body) {
      input.weightKg = body.weightKg ?? null;
    }

    const result = await updateSet(createDb(c.env.DB), input);

    if (result.status === "not_found") return c.json({ status: "not_found" }, 404);
    if (result.status === "no_fields") return c.json({ error: "no fields to update" }, 400);
    if (result.status === "exercise_not_found") {
      return c.json({ error: `exercise not found: ${body.exercise}` }, 400);
    }
    if (result.status === "weight_not_allowed") {
      return c.json({ error: "negative weight_kg is only allowed for bodyweight exercises" }, 400);
    }
    if (result.status === "measure_mismatch") {
      return c.json({ error: `this exercise is measured by ${result.measure}` }, 400);
    }
    if (result.status === "ambiguous") return ambiguousResponse(c, result.candidates);
    return c.json(result, 200);
  });

  app.delete("/:id", async (c) => {
    const userId = c.get("user").userId;
    const setId = Number(c.req.param("id"));
    if (!Number.isInteger(setId)) return c.json({ error: "invalid set id" }, 400);

    const result = await deleteSet(createDb(c.env.DB), { userId, setId });
    if (result.status === "not_found") return c.json({ status: "not_found" }, 404);
    return c.body(null, 204);
  });

  // ?date=YYYY-MM-DD returns that day instead of today, so the recording screen can list the
  // sets for a past date the user picked (FUJ-774). The route keeps its /today name because
  // today is still the default and the SPA is its only caller.
  app.get("/today", async (c) => {
    const userId = c.get("user").userId;
    const db = createDb(c.env.DB);
    const date = c.req.query("date");
    const parsedDate = performedOnSchema.safeParse(date);
    if (!parsedDate.success) {
      return c.json({ error: parsedDate.error.issues[0]?.message ?? "invalid date" }, 400);
    }
    const days = await getRecentWorkouts(db, {
      userId,
      days: 1,
      limit: 200,
      on: parsedDate.data,
    });
    const [day] = await attachExerciseNames(db, days);
    return c.json({ performedOn: day?.performedOn ?? null, entries: day?.entries ?? [] });
  });

  return app;
}
