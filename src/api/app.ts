import { Hono } from "hono";
import type { Env } from "../env";
import { createAuthApp } from "./auth";
import { createExercisesApp } from "./exercises";
import { createSetsApp } from "./sets";
import { createWorkoutsApp } from "./workouts";

export function createApiApp(opts: { fetchImpl?: typeof fetch } = {}) {
  const app = new Hono<{ Bindings: Env }>();
  app.route("/auth", createAuthApp(opts));
  app.route("/exercises", createExercisesApp());
  app.route("/sets", createSetsApp());
  app.route("/workouts", createWorkoutsApp());
  return app;
}
