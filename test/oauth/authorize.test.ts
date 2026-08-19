import { describe, test, expect, beforeEach } from "vitest";
import { env } from "cloudflare:test";
import type { AuthRequest, ClientInfo, OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { createAuthorizeApp } from "../../src/oauth/authorize-app";
import { signState, verifyState } from "../../src/oauth/state";
import { testDb } from "../helpers/db";
import { allowedEmails } from "../../src/db/schema";
import type { Env } from "../../src/env";

const STATE_SECRET = "test-state-secret";

const sampleAuthRequest: AuthRequest = {
  responseType: "code",
  clientId: "client-123",
  redirectUri: "https://client.example.com/callback",
  scope: ["workouts:read", "workouts:write"],
  state: "client-state",
  codeChallenge: "challenge",
  codeChallengeMethod: "S256",
};

const sampleClient: ClientInfo = {
  clientId: "client-123",
  redirectUris: [sampleAuthRequest.redirectUri],
  tokenEndpointAuthMethod: "none",
};

function fakeOAuthHelpers(overrides: Partial<OAuthHelpers> = {}): OAuthHelpers {
  return {
    parseAuthRequest: async () => sampleAuthRequest,
    lookupClient: async () => sampleClient,
    completeAuthorization: async () => ({ redirectTo: "https://client.example.com/callback?code=abc" }),
    createClient: async () => sampleClient,
    listClients: async () => ({ items: [] }),
    updateClient: async () => null,
    deleteClient: async () => {},
    listUserGrants: async () => ({ items: [] }),
    revokeGrant: async () => {},
    unwrapToken: async () => null,
    exchangeToken: async () => {
      throw new Error("not implemented in test double");
    },
    purgeExpiredData: async () => ({
      grantsChecked: 0,
      grantsPurged: 0,
      tokensChecked: 0,
      tokensPurged: 0,
      complete: true,
    }),
    ...overrides,
  } as OAuthHelpers;
}

const fakeAssets = {
  fetch: async () => new Response("not found", { status: 404 }),
} as unknown as Fetcher;

function baseEnv(oauthProvider: OAuthHelpers): Env {
  return {
    DB: env.DB,
    OAUTH_KV: env.OAUTH_KV,
    OAUTH_PROVIDER: oauthProvider,
    ASSETS: fakeAssets,
    GOOGLE_CLIENT_ID: "google-client-id",
    GOOGLE_CLIENT_SECRET: "google-client-secret",
    OAUTH_STATE_SECRET: STATE_SECRET,
    SESSION_SECRET: "test-session-secret",
    RATE_LIMITER: env.RATE_LIMITER,
    RATE_LIMITER_IP: env.RATE_LIMITER_IP,
    RATE_LIMITER_REGISTER: env.RATE_LIMITER_REGISTER,
  };
}

describe("GET /authorize", () => {
  test("redirects to Google with a signed state parameter", async () => {
    const app = createAuthorizeApp();
    const res = await app.request(
      "https://mcp.example.com/authorize?client_id=client-123",
      {},
      baseEnv(fakeOAuthHelpers()),
    );
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("location")!);
    expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(location.searchParams.get("state")).toBeTruthy();
  });

  test("sets a login_state cookie bound to the signed state (login CSRF protection)", async () => {
    const app = createAuthorizeApp();
    const res = await app.request(
      "https://mcp.example.com/authorize?client_id=client-123",
      {},
      baseEnv(fakeOAuthHelpers()),
    );
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/login_state=/);
    expect(setCookie).toMatch(/HttpOnly/i);

    const cookieNonce = /login_state=([^;]+)/.exec(setCookie)?.[1];
    const location = new URL(res.headers.get("location")!);
    const state = location.searchParams.get("state")!;
    const { browserNonce } = await verifyState(STATE_SECRET, state);
    expect(browserNonce).toBe(cookieNonce);
  });

  test("returns 400 for an unknown client", async () => {
    const app = createAuthorizeApp();
    const res = await app.request(
      "https://mcp.example.com/authorize?client_id=client-123",
      {},
      baseEnv(fakeOAuthHelpers({ lookupClient: async () => null })),
    );
    expect(res.status).toBe(400);
  });
});

describe("GET /callback", () => {
  let db: ReturnType<typeof testDb>;

  beforeEach(() => {
    db = testDb();
  });

  test("rejects an email that is not on the allow list", async () => {
    const browserNonce = "browser-nonce";
    const state = await signState(STATE_SECRET, sampleAuthRequest, browserNonce);
    const app = createAuthorizeApp({
      fetchImpl: async (input) => {
        const url = typeof input === "string" ? input : (input as Request).url;
        if (url.includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "google-token" }), { status: 200 });
        }
        if (url.includes("googleapis.com/oauth2/v3/userinfo")) {
          return new Response(
            JSON.stringify({ email: "uninvited@example.com", sub: "1", email_verified: true }),
            { status: 200 },
          );
        }
        throw new Error(`unexpected fetch: ${url}`);
      },
    });

    const res = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `login_state=${browserNonce}` } },
      baseEnv(fakeOAuthHelpers()),
    );
    expect(res.status).toBe(403);
  });

  test("rejects a callback whose login_state cookie doesn't match the signed state (login CSRF)", async () => {
    const state = await signState(STATE_SECRET, sampleAuthRequest, "browser-nonce");
    const app = createAuthorizeApp({
      fetchImpl: async () => {
        throw new Error("should not reach Google when the browser binding fails");
      },
    });

    const res = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(state)}`,
      { headers: { cookie: "login_state=attacker-nonce" } },
      baseEnv(fakeOAuthHelpers()),
    );
    expect(res.status).toBe(400);
  });

  test("rejects a callback with no login_state cookie at all", async () => {
    const state = await signState(STATE_SECRET, sampleAuthRequest, "browser-nonce");
    const app = createAuthorizeApp({
      fetchImpl: async () => {
        throw new Error("should not reach Google when the browser binding fails");
      },
    });

    const res = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(state)}`,
      {},
      baseEnv(fakeOAuthHelpers()),
    );
    expect(res.status).toBe(400);
  });

  test("completes authorization for an invited email", async () => {
    await db.insert(allowedEmails).values({ email: "invited@example.com" });

    const browserNonce = "browser-nonce";
    const state = await signState(STATE_SECRET, sampleAuthRequest, browserNonce);
    let capturedProps: unknown;
    const app = createAuthorizeApp({
      fetchImpl: async (input) => {
        const url = typeof input === "string" ? input : (input as Request).url;
        if (url.includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "google-token" }), { status: 200 });
        }
        if (url.includes("googleapis.com/oauth2/v3/userinfo")) {
          return new Response(
            JSON.stringify({ email: "invited@example.com", sub: "1", email_verified: true }),
            { status: 200 },
          );
        }
        throw new Error(`unexpected fetch: ${url}`);
      },
    });

    const oauthProvider = fakeOAuthHelpers({
      completeAuthorization: async (options) => {
        capturedProps = options.props;
        return { redirectTo: "https://client.example.com/callback?code=abc" };
      },
    });

    const res = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `login_state=${browserNonce}` } },
      baseEnv(oauthProvider),
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://client.example.com/callback?code=abc");
    expect(capturedProps).toMatchObject({
      email: "invited@example.com",
      scope: ["workouts:read", "workouts:write"],
    });
  });
});
