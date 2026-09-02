import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { AuthorizationError, type AuthRequest } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../env";
import { SUPPORTED_SCOPES, type SupportedScope } from "../env";
import { createDb } from "../db/client";
import { findOrCreateUser, isEmailInvited } from "../domain/users";
import { signState, verifyState } from "./state";
import { buildGoogleAuthorizeUrl, exchangeGoogleCode, fetchGoogleUser } from "./google";
import { PRIVACY_PAGE } from "../privacy-page";
import { setupPage } from "../setup-page";

// Binds this authorization flow to the browser that started it, mirroring
// src/api/auth.ts's login_state cookie — prevents an attacker from completing their own
// Google login and replaying the resulting code+state into a victim's browser (login CSRF).
const LOGIN_STATE_COOKIE = "login_state";
const LOGIN_STATE_MAX_AGE_SECONDS = 600;

function callbackUrl(requestUrl: string): string {
  return new URL("/callback", requestUrl).toString();
}

function grantedScopeFor(requested: string[]): SupportedScope[] {
  const wanted = requested.length > 0 ? requested : SUPPORTED_SCOPES;
  return SUPPORTED_SCOPES.filter((s) => wanted.includes(s));
}

export function createAuthorizeApp(opts: { fetchImpl?: typeof fetch } = {}) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const app = new Hono<{ Bindings: Env }>();

  app.get("/privacy", (c) => c.html(PRIVACY_PAGE));

  app.get("/setup", (c) => c.html(setupPage(new URL(c.req.url).origin)));

  app.get("/authorize", async (c) => {
    let oauthRequest: AuthRequest;
    try {
      oauthRequest = await c.env.OAUTH_PROVIDER.parseAuthRequest(c.req.raw);
    } catch (error) {
      if (!(error instanceof AuthorizationError)) throw error;
      if (!error.redirectUri) {
        return c.text(error.description, 400);
      }
      const redirect = new URL(error.redirectUri);
      redirect.searchParams.set("error", error.code);
      redirect.searchParams.set("error_description", error.description);
      if (error.state) redirect.searchParams.set("state", error.state);
      if (error.issuer) redirect.searchParams.set("iss", error.issuer);
      return c.redirect(redirect.toString(), 302);
    }

    const client = await c.env.OAUTH_PROVIDER.lookupClient(oauthRequest.clientId);
    if (!client) {
      return c.text("Unknown OAuth client", 400);
    }

    const browserNonce = crypto.randomUUID();
    const state = await signState(c.env.OAUTH_STATE_SECRET, oauthRequest, browserNonce);
    setCookie(c, LOGIN_STATE_COOKIE, browserNonce, {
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

  app.get("/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state");
    const expectedBrowserNonce = getCookie(c, LOGIN_STATE_COOKIE);
    deleteCookie(c, LOGIN_STATE_COOKIE, { path: "/" });
    if (!code || !state) {
      return c.text("Missing code or state parameter", 400);
    }

    let authRequest: AuthRequest;
    let browserNonce: string;
    try {
      ({ authRequest, browserNonce } = await verifyState(c.env.OAUTH_STATE_SECRET, state));
    } catch {
      return c.text("Invalid or expired state parameter", 400);
    }
    if (!expectedBrowserNonce || expectedBrowserNonce !== browserNonce) {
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

    const grantedScope = grantedScopeFor(authRequest.scope);
    if (grantedScope.length === 0) {
      return c.text("Requested scope is not supported", 400);
    }

    const user = await findOrCreateUser(db, googleUser.email);

    const { redirectTo } = await c.env.OAUTH_PROVIDER.completeAuthorization({
      request: authRequest,
      userId: String(user.id),
      metadata: { email: googleUser.email },
      scope: grantedScope,
      props: { userId: user.id, email: googleUser.email, scope: grantedScope },
    });

    return c.redirect(redirectTo, 302);
  });

  return app;
}
