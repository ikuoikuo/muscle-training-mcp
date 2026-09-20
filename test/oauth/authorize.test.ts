import { describe, test, expect, beforeEach } from "vitest";
import { env } from "cloudflare:test";
import type { AuthRequest, ClientInfo, OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { createAuthorizeApp } from "../../src/oauth/authorize-app";
import { signState, verifyState, signApprovalTicket } from "../../src/oauth/state";
import { testDb } from "../helpers/db";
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
  beforeEach(() => {
    testDb();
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

  function googleFetch(email: string): typeof fetch {
    return (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "google-token" }), { status: 200 });
      }
      if (url.includes("googleapis.com/oauth2/v3/userinfo")) {
        return new Response(JSON.stringify({ email, sub: "1", email_verified: true }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as unknown as typeof fetch;
  }

  function extractTicket(html: string): string {
    const match = /name="ticket" value="([^"]+)"/.exec(html);
    if (!match) throw new Error(`no ticket found in:\n${html}`);
    return match[1];
  }

  // FUJ-767: registration is open, so a first-time email is authorized, not rejected —
  // FUJ-771 adds the approval screen on top of that first-time flow.
  test("first callback for a first-time email shows the approval page and issues no token", async () => {
    const browserNonce = "browser-nonce";
    const state = await signState(STATE_SECRET, sampleAuthRequest, browserNonce);
    const app = createAuthorizeApp({ fetchImpl: googleFetch("newcomer@example.com") });

    const oauthProvider = fakeOAuthHelpers({
      completeAuthorization: async () => {
        throw new Error("must not issue a token before the user approves");
      },
    });

    const res = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `login_state=${browserNonce}` } },
      baseEnv(oauthProvider),
    );

    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).not.toContain(sampleAuthRequest.redirectUri);
    expect(html).toContain("newcomer@example.com");
  });

  test("approving the ticket issues a token, redirects, and remembers the approval", async () => {
    const browserNonce = "browser-nonce";
    const state = await signState(STATE_SECRET, sampleAuthRequest, browserNonce);
    const app = createAuthorizeApp({ fetchImpl: googleFetch("invited@example.com") });

    let capturedProps: unknown;
    let approvedKvKey: string | undefined;
    let approvedKvOpts: KVNamespacePutOptions | undefined;
    const kv = env.OAUTH_KV;
    const oauthProvider = fakeOAuthHelpers({
      completeAuthorization: async (options) => {
        capturedProps = options.props;
        return { redirectTo: "https://client.example.com/callback?code=abc" };
      },
    });
    const testEnv = { ...baseEnv(oauthProvider) };
    testEnv.OAUTH_KV = {
      get: kv.get.bind(kv),
      put: async (key: string, value: string, opts?: KVNamespacePutOptions) => {
        approvedKvKey = key;
        approvedKvOpts = opts;
        return kv.put(key, value, opts);
      },
    } as unknown as KVNamespace;

    const callbackRes = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `login_state=${browserNonce}` } },
      testEnv,
    );
    const ticket = extractTicket(await callbackRes.text());

    const approveRes = await app.request(
      "https://mcp.example.com/oauth/approve",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ticket, decision: "approve" }),
      },
      testEnv,
    );

    expect(approveRes.status).toBe(302);
    expect(approveRes.headers.get("location")).toBe("https://client.example.com/callback?code=abc");
    expect(capturedProps).toMatchObject({
      email: "invited@example.com",
      scope: ["workouts:read", "workouts:write"],
    });
    expect(approvedKvKey).toMatch(/^approved:.+:client-123$/);
    expect(approvedKvOpts?.expirationTtl).toBe(180 * 24 * 60 * 60);
  });

  test("a second callback after approval skips the approval page and redirects directly", async () => {
    const browserNonce = "browser-nonce";
    const app = createAuthorizeApp({ fetchImpl: googleFetch("invited@example.com") });
    const oauthProvider = fakeOAuthHelpers({
      completeAuthorization: async () => ({ redirectTo: "https://client.example.com/callback?code=abc" }),
    });
    const testEnv = baseEnv(oauthProvider);

    const firstState = await signState(STATE_SECRET, sampleAuthRequest, browserNonce);
    const firstRes = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(firstState)}`,
      { headers: { cookie: `login_state=${browserNonce}` } },
      testEnv,
    );
    const ticket = extractTicket(await firstRes.text());
    await app.request(
      "https://mcp.example.com/oauth/approve",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ticket, decision: "approve" }),
      },
      testEnv,
    );

    const secondState = await signState(STATE_SECRET, sampleAuthRequest, browserNonce);
    const secondRes = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(secondState)}`,
      { headers: { cookie: `login_state=${browserNonce}` } },
      testEnv,
    );

    expect(secondRes.status).toBe(302);
    expect(secondRes.headers.get("location")).toBe("https://client.example.com/callback?code=abc");
  });

  test("denying the ticket redirects with access_denied and issues no token", async () => {
    const browserNonce = "browser-nonce";
    const state = await signState(STATE_SECRET, sampleAuthRequest, browserNonce);
    const app = createAuthorizeApp({ fetchImpl: googleFetch("invited@example.com") });
    const oauthProvider = fakeOAuthHelpers({
      completeAuthorization: async () => {
        throw new Error("must not issue a token when the user denies");
      },
    });
    const testEnv = baseEnv(oauthProvider);

    const callbackRes = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `login_state=${browserNonce}` } },
      testEnv,
    );
    const ticket = extractTicket(await callbackRes.text());

    const denyRes = await app.request(
      "https://mcp.example.com/oauth/approve",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ticket, decision: "deny" }),
      },
      testEnv,
    );

    expect(denyRes.status).toBe(302);
    const location = new URL(denyRes.headers.get("location")!);
    expect(location.origin + location.pathname).toBe(sampleAuthRequest.redirectUri);
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.get("state")).toBe(sampleAuthRequest.state);
  });

  test("rejects a tampered approval ticket", async () => {
    const app = createAuthorizeApp();
    const res = await app.request(
      "https://mcp.example.com/oauth/approve",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ticket: "not-a-real-ticket", decision: "approve" }),
      },
      baseEnv(fakeOAuthHelpers()),
    );
    expect(res.status).toBe(400);
  });

  test("rejects an expired approval ticket", async () => {
    const ticket = await signApprovalTicket(STATE_SECRET, {
      authRequest: sampleAuthRequest,
      userId: "1",
      email: "invited@example.com",
      scope: ["workouts:read"],
    });

    const originalNow = Date.now;
    Date.now = () => originalNow() + 11 * 60 * 1000;
    try {
      const app = createAuthorizeApp();
      const res = await app.request(
        "https://mcp.example.com/oauth/approve",
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ ticket, decision: "approve" }),
        },
        baseEnv(fakeOAuthHelpers()),
      );
      expect(res.status).toBe(400);
    } finally {
      Date.now = originalNow;
    }
  });

  test("escapes a client name containing a script tag on the approval page", async () => {
    const browserNonce = "browser-nonce";
    const state = await signState(STATE_SECRET, sampleAuthRequest, browserNonce);
    const app = createAuthorizeApp({ fetchImpl: googleFetch("invited@example.com") });
    const oauthProvider = fakeOAuthHelpers({
      lookupClient: async () => ({
        ...sampleClient,
        clientName: "<script>alert(1)</script>",
      }),
    });

    const res = await app.request(
      `https://mcp.example.com/callback?code=abc&state=${encodeURIComponent(state)}`,
      { headers: { cookie: `login_state=${browserNonce}` } },
      baseEnv(oauthProvider),
    );

    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});
