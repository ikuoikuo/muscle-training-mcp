import { Hono } from "hono";
import type { Env } from "../env";
import { createAuthApp } from "./auth";
import { createExercisesApp } from "./exercises";
import { createSetsApp } from "./sets";
import { createWorkoutsApp } from "./workouts";
import { resolveOptionalUserId } from "./middleware";
import { enforceRateLimit, rateLimitKey } from "../middleware/rate-limit";

export function createApiApp(opts: { fetchImpl?: typeof fetch } = {}) {
  const app = new Hono<{ Bindings: Env }>();

  app.use("*", async (c, next) => {
    const userId = await resolveOptionalUserId(c);
    const limited = await enforceRateLimit(c.env.RATE_LIMITER, rateLimitKey(c.req.raw, userId));
    if (limited) return limited;
    await next();
  });

  app.route("/auth", createAuthApp(opts));
  app.route("/exercises", createExercisesApp());
  app.route("/sets", createSetsApp());
  app.route("/workouts", createWorkoutsApp());
  return app;
}
