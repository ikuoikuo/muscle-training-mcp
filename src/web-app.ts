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
    // Fall back to "/" and not "/index.html": the static-assets layer applies
    // html_handling (auto-trailing-slash) and answers /index.html with a 307 to
    // /, which we would hand straight back to the browser. Deep links such as
    // /history then bounce the user to the root tab instead of rendering.
    const indexUrl = new URL("/", url);
    return c.env.ASSETS.fetch(new Request(indexUrl, c.req.raw));
  });

  return app;
}
