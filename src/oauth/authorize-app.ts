import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { AuthorizationError, type AuthRequest } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../env";
import { SUPPORTED_SCOPES, type SupportedScope } from "../env";
import { createDb } from "../db/client";
import { findOrCreateUser } from "../domain/users";
import { signState, verifyState, signApprovalTicket, verifyApprovalTicket } from "./state";
import { buildGoogleAuthorizeUrl, exchangeGoogleCode, fetchGoogleUser } from "./google";
import { PRIVACY_PAGE } from "../privacy-page";
import { renderApprovalPage } from "./approval-page";

// 「初回だけ承認画面、以降は無言で通す」を憶えておく先。ユーザーが Claude を使う
// たびに毎回この画面を出さないための記録なので、ここを削ると日常の使用感が壊れる。
const APPROVAL_TTL_SECONDS = 180 * 24 * 60 * 60;
const APPROVAL_TICKET_MAX_AGE_SECONDS = 600;

function approvalKey(userId: string, clientId: string): string {
  return `approved:${userId}:${clientId}`;
}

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
    const grantedScope = grantedScopeFor(authRequest.scope);
    if (grantedScope.length === 0) {
      return c.text("Requested scope is not supported", 400);
    }

    const user = await findOrCreateUser(db, googleUser.email);
    const userId = String(user.id);

    const alreadyApproved = await c.env.OAUTH_KV.get(approvalKey(userId, authRequest.clientId));
    if (alreadyApproved) {
      const { redirectTo } = await c.env.OAUTH_PROVIDER.completeAuthorization({
        request: authRequest,
        userId,
        metadata: { email: googleUser.email },
        scope: grantedScope,
        props: { userId: user.id, email: googleUser.email, scope: grantedScope },
      });
      return c.redirect(redirectTo, 302);
    }

    const client = await c.env.OAUTH_PROVIDER.lookupClient(authRequest.clientId);
    const ticket = await signApprovalTicket(c.env.OAUTH_STATE_SECRET, {
      authRequest,
      userId,
      email: googleUser.email,
      scope: grantedScope,
    });
    return c.html(
      renderApprovalPage({
        clientName: client?.clientName ?? authRequest.clientId,
        redirectUri: authRequest.redirectUri,
        scope: grantedScope,
        email: googleUser.email,
        ticket,
      }),
    );
  });

  app.post("/oauth/approve", async (c) => {
    const body = await c.req.parseBody();
    const ticket = body.ticket;
    if (typeof ticket !== "string") {
      return c.text("Missing approval ticket", 400);
    }

    let payload;
    try {
      payload = await verifyApprovalTicket(c.env.OAUTH_STATE_SECRET, ticket, APPROVAL_TICKET_MAX_AGE_SECONDS);
    } catch {
      return c.text("Invalid or expired approval ticket", 400);
    }

    // Origin is the ticket, not the query string: OAuthProvider already validated it
    // against the client's registered redirect_uris when the ticket was issued at /callback.
    // Taking it from the request instead would be an open redirect.
    const { authRequest } = payload;

    if (body.decision !== "approve") {
      const redirect = new URL(authRequest.redirectUri);
      redirect.searchParams.set("error", "access_denied");
      if (authRequest.state) redirect.searchParams.set("state", authRequest.state);
      return c.redirect(redirect.toString(), 302);
    }

    const { redirectTo } = await c.env.OAUTH_PROVIDER.completeAuthorization({
      request: authRequest,
      userId: payload.userId,
      metadata: { email: payload.email },
      scope: payload.scope,
      props: { userId: Number(payload.userId), email: payload.email, scope: payload.scope },
    });

    await c.env.OAUTH_KV.put(approvalKey(payload.userId, authRequest.clientId), "1", {
      expirationTtl: APPROVAL_TTL_SECONDS,
    });

    return c.redirect(redirectTo, 302);
  });

  return app;
}
