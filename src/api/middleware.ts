import { createMiddleware } from "hono/factory";
import { getCookie } from "hono/cookie";
import type { Env } from "../env";
import { SESSION_COOKIE_NAME, verifySessionToken, type SessionPayload } from "../session";

export type SessionUser = SessionPayload;

export const requireSession = createMiddleware<{
  Bindings: Env;
  Variables: { user: SessionUser };
}>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) {
    return c.json({ error: "unauthorized" }, 401);
  }
  try {
    c.set("user", await verifySessionToken(c.env.SESSION_SECRET, token));
  } catch {
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
});
