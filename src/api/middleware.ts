import { createMiddleware } from "hono/factory";
import { getCookie } from "hono/cookie";
import type { Context } from "hono";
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

// Best-effort session read for rate-limit keying: unlike requireSession, an
// absent or invalid cookie is not an error here, just a signal to fall back
// to the IP-based rate limit key.
export async function resolveOptionalUserId(c: Context<{ Bindings: Env }>): Promise<number | undefined> {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) return undefined;
  try {
    return (await verifySessionToken(c.env.SESSION_SECRET, token)).userId;
  } catch {
    return undefined;
  }
}
