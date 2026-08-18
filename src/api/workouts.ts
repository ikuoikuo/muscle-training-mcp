import { Hono } from "hono";
import type { Env } from "../env";
import { createDb } from "../db/client";
import { getRecentWorkouts } from "../domain/workouts";
import { requireSession, type SessionUser } from "./middleware";
import { attachExerciseNames } from "./serialize";
import { recentWorkoutsDaysSchema, recentWorkoutsLimitSchema } from "../schemas";

type Bindings = { Bindings: Env; Variables: { user: SessionUser } };

export function createWorkoutsApp() {
  const app = new Hono<Bindings>();
  app.use("*", requireSession);

  app.get("/recent", async (c) => {
    const userId = c.get("user").userId;
    const daysParsed = recentWorkoutsDaysSchema.safeParse(c.req.query("days"));
    const limitParsed = recentWorkoutsLimitSchema.safeParse(c.req.query("limit"));
    if (!daysParsed.success || !limitParsed.success) {
      return c.json({ error: "invalid days or limit query param" }, 400);
    }
    const db = createDb(c.env.DB);

    const days = await getRecentWorkouts(db, {
      userId,
      days: daysParsed.data,
      limit: limitParsed.data,
    });
    return c.json({ days: await attachExerciseNames(db, days) });
  });

  return app;
}
