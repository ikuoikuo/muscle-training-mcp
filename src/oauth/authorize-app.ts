import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { AuthorizationError, type AuthRequest } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../env";
import { SUPPORTED_SCOPES, type SupportedScope } from "../env";
import { createDb } from "../db/client";
import { allowedEmails, users } from "../db/schema";
import { signState, verifyState } from "./state";
import { buildGoogleAuthorizeUrl, exchangeGoogleCode, fetchGoogleUser } from "./google";
import { PRIVACY_PAGE } from "../privacy-page";

function callbackUrl(requestUrl: string): string {
  return new URL("/callback", requestUrl).toString();
}

function grantedScopeFor(requested: string[]): SupportedScope[] {
  const wanted = requested.length > 0 ? requested : SUPPORTED_SCOPES;
  return SUPPORTED_SCOPES.filter((s) => wanted.includes(s));
}

async function findOrCreateUser(db: ReturnType<typeof createDb>, email: string) {
  const [existing] = await db.select().from(users).where(eq(users.email, email));
  if (existing) return existing;
  const [created] = await db.insert(users).values({ email }).returning();
  return created;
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

    const state = await signState(c.env.OAUTH_STATE_SECRET, oauthRequest);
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
    if (!code || !state) {
      return c.text("Missing code or state parameter", 400);
    }

    let authRequest: AuthRequest;
    try {
      authRequest = await verifyState(c.env.OAUTH_STATE_SECRET, state);
    } catch {
      return c.text("Invalid or expired state parameter", 400);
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
    const [invited] = await db
      .select()
      .from(allowedEmails)
      .where(eq(allowedEmails.email, googleUser.email));
    if (!invited) {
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
