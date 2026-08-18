import { Hono } from "hono";
import type { Env } from "./env";
import { createAuthorizeApp } from "./oauth/authorize-app";
import { createApiApp } from "./api/app";

export function createWebApp(opts: { fetchImpl?: typeof fetch } = {}) {
  const app = new Hono<{ Bindings: Env }>();
  app.route("/", createAuthorizeApp(opts));
  app.route("/api", createApiApp(opts));

  app.get("*", async (c) => {
    const url = new URL(c.req.url);
    const assetRes = await c.env.ASSETS.fetch(new Request(url, c.req.raw));
    if (assetRes.status !== 404) return assetRes;
    const indexUrl = new URL("/index.html", url);
    return c.env.ASSETS.fetch(new Request(indexUrl, c.req.raw));
  });

  return app;
}
