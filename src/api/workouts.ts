import { Hono } from "hono";
import type { Env } from "../env";
import { createDb } from "../db/client";
import { getRecentWorkouts } from "../domain/workouts";
import { requireSession, type SessionUser } from "./middleware";
import { attachExerciseNames } from "./serialize";

type Bindings = { Bindings: Env; Variables: { user: SessionUser } };

export function createWorkoutsApp() {
  const app = new Hono<Bindings>();
  app.use("*", requireSession);

  app.get("/recent", async (c) => {
    const userId = c.get("user").userId;
    const daysParam = c.req.query("days");
    const limitParam = c.req.query("limit");
    const db = createDb(c.env.DB);

    const days = await getRecentWorkouts(db, {
      userId,
      days: daysParam !== undefined ? Number(daysParam) : undefined,
      limit: limitParam !== undefined ? Number(limitParam) : undefined,
    });
    return c.json({ days: await attachExerciseNames(db, days) });
  });

  return app;
}
