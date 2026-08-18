import { Hono } from "hono";
import type { Env } from "../env";
import { createDb } from "../db/client";
import { logSets, deleteSet, getRecentWorkouts } from "../domain/workouts";
import { requireSession, type SessionUser } from "./middleware";
import { attachExerciseNames, serializeExercise } from "./serialize";

type Bindings = { Bindings: Env; Variables: { user: SessionUser } };

export function createSetsApp() {
  const app = new Hono<Bindings>();
  app.use("*", requireSession);

  app.post("/", async (c) => {
    const userId = c.get("user").userId;
    const body = await c.req.json<{
      exercise?: string;
      // Omit or pass null for a bodyweight set — weight_kg is stored as NULL, never 0
      // (docs/design.md §5.1).
      weightKg?: number | null;
      reps?: number | number[];
      sets?: number;
      performedOn?: string;
    }>();
    if (!body.exercise || body.reps === undefined) {
      return c.json({ error: "exercise and reps are required" }, 400);
    }

    const result = await logSets(createDb(c.env.DB), {
      userId,
      exercise: body.exercise,
      weightKg: body.weightKg ?? null,
      reps: body.reps,
      sets: body.sets,
      performedOn: body.performedOn,
    });

    if (result.status === "not_found") return c.json({ status: "not_found" }, 404);
    if (result.status === "ambiguous") {
      return c.json(
        { status: "ambiguous", candidates: result.candidates.map(serializeExercise) },
        409,
      );
    }
    return c.json(result, 201);
  });

  app.delete("/:id", async (c) => {
    const userId = c.get("user").userId;
    const setId = Number(c.req.param("id"));
    if (!Number.isInteger(setId)) return c.json({ error: "invalid set id" }, 400);

    const result = await deleteSet(createDb(c.env.DB), { userId, setId });
    if (result.status === "not_found") return c.json({ status: "not_found" }, 404);
    return c.body(null, 204);
  });

  app.get("/today", async (c) => {
    const userId = c.get("user").userId;
    const db = createDb(c.env.DB);
    const days = await getRecentWorkouts(db, { userId, days: 1, limit: 200 });
    const [today] = await attachExerciseNames(db, days);
    return c.json({ performedOn: today?.performedOn ?? null, entries: today?.entries ?? [] });
  });

  return app;
}
