import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Env } from "../env";
import { createDb } from "../db/client";
import { findOrCreateUser, isEmailInvited } from "../domain/users";
import { buildGoogleAuthorizeUrl, exchangeGoogleCode, fetchGoogleUser } from "../oauth/google";
import {
  createSessionToken,
  verifySessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "../session";

const LOGIN_STATE_COOKIE = "login_state";
const LOGIN_STATE_MAX_AGE_SECONDS = 600;

function callbackUrl(requestUrl: string): string {
  return new URL("/api/auth/google/callback", requestUrl).toString();
}

export function createAuthApp(opts: { fetchImpl?: typeof fetch } = {}) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const app = new Hono<{ Bindings: Env }>();

  app.get("/google/login", (c) => {
    const state = crypto.randomUUID();
    setCookie(c, LOGIN_STATE_COOKIE, state, {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      path: "/",
      maxAge: LOGIN_STATE_MAX_AGE_SECONDS,
    });
    const googleUrl = buildGoogleAuthorizeUrl(
      {
        clientId: c.env.GOOGLE_CLIENT_ID,
        clientSecret: c.env.GOOGLE_CLIENT_SECRET,
        redirectUri: callbackUrl(c.req.url),
      },
      state,
    );
    return c.redirect(googleUrl, 302);
  });

  app.get("/google/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state");
    const expectedState = getCookie(c, LOGIN_STATE_COOKIE);
    deleteCookie(c, LOGIN_STATE_COOKIE, { path: "/" });

    if (!code || !state || !expectedState || state !== expectedState) {
      return c.text("Invalid or expired login state", 400);
    }

    const accessToken = await exchangeGoogleCode(
      {
        clientId: c.env.GOOGLE_CLIENT_ID,
        clientSecret: c.env.GOOGLE_CLIENT_SECRET,
        redirectUri: callbackUrl(c.req.url),
      },
      code,
      fetchImpl,
    );
    const googleUser = await fetchGoogleUser(accessToken, fetchImpl);

    const db = createDb(c.env.DB);
    if (!(await isEmailInvited(db, googleUser.email))) {
      return c.text("このメールアドレスは招待されていません。", 403);
    }

    const user = await findOrCreateUser(db, googleUser.email);
    const token = await createSessionToken(c.env.SESSION_SECRET, {
      userId: user.id,
      email: user.email,
    });
    setCookie(c, SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });

    return c.redirect("/", 302);
  });

  app.get("/session", async (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    if (!token) return c.json({ authenticated: false }, 401);
    try {
      const payload = await verifySessionToken(c.env.SESSION_SECRET, token);
      return c.json({
        authenticated: true,
        user: { id: payload.userId, email: payload.email },
      });
    } catch {
      return c.json({ authenticated: false }, 401);
    }
  });

  app.post("/logout", (c) => {
    deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
    return c.body(null, 204);
  });

  return app;
}
