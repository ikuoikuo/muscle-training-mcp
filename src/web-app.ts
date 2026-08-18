import { Hono } from "hono";
import type { Env } from "./env";
import { createAuthorizeApp } from "./oauth/authorize-app";
import { createApiApp } from "./api/app";

export function createWebApp(opts: { fetchImpl?: typeof fetch } = {}) {
  const app = new Hono<{ Bindings: Env }>();
  app.route("/", createAuthorizeApp(opts));
  app.route("/api", createApiApp(opts));
  return app;
}
