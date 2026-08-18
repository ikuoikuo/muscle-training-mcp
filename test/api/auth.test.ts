import { describe, test, expect, beforeEach } from "vitest";
import { createAuthApp } from "../../src/api/auth";
import { verifySessionToken } from "../../src/session";
import { testDb } from "../helpers/db";
import { testEnv, SESSION_SECRET } from "../helpers/env";
import { allowedEmails } from "../../src/db/schema";
import type { Db } from "../../src/db/client";

function extractCookie(setCookieHeader: string | null, name: string): string | null {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
  return match ? match[1] : null;
}

describe("GET /google/login", () => {
  test("redirects to Google and sets a login_state cookie matching the state param", async () => {
    const app = createAuthApp();
    const res = await app.request("https://ui.example.com/google/login", {}, testEnv());

    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("location")!);
    expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");

    const stateParam = location.searchParams.get("state");
    const stateCookie = extractCookie(res.headers.get("set-cookie"), "login_state");
    expect(stateParam).toBeTruthy();
    expect(stateCookie).toBe(stateParam);
  });
});

describe("GET /google/callback", () => {
  let db: Db;

  beforeEach(() => {
    db = testDb();
  });

  test("rejects when the state param does not match the login_state cookie", async () => {
    const app = createAuthApp();
    const res = await app.request(
      "https://ui.example.com/google/callback?code=abc&state=mismatched",
      { headers: { cookie: "login_state=expected-state" } },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("rejects an email that is not on the allow list", async () => {
    const app = createAuthApp({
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
      "https://ui.example.com/google/callback?code=abc&state=s1",
      { headers: { cookie: "login_state=s1" } },
      testEnv(),
    );
    expect(res.status).toBe(403);
  });

  test("sets a session cookie and redirects home for an invited email", async () => {
    await db.insert(allowedEmails).values({ email: "invited@example.com" });

    const app = createAuthApp({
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
    const res = await app.request(
      "https://ui.example.com/google/callback?code=abc&state=s1",
      { headers: { cookie: "login_state=s1" } },
      testEnv(),
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");

    const sessionCookie = extractCookie(res.headers.get("set-cookie"), "session");
    expect(sessionCookie).toBeTruthy();
    const payload = await verifySessionToken(SESSION_SECRET, sessionCookie!);
    expect(payload.email).toBe("invited@example.com");
  });
});

describe("GET /session", () => {
  test("returns 401 when there is no session cookie", async () => {
    const app = createAuthApp();
    const res = await app.request("https://ui.example.com/session", {}, testEnv());
    expect(res.status).toBe(401);
  });

  test("returns the authenticated user for a valid session cookie", async () => {
    const app = createAuthApp();
    const { createSessionToken } = await import("../../src/session");
    const token = await createSessionToken(SESSION_SECRET, { userId: 42, email: "me@example.com" });
    const res = await app.request(
      "https://ui.example.com/session",
      { headers: { cookie: `session=${token}` } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ authenticated: true, user: { id: 42, email: "me@example.com" } });
  });
});

describe("POST /logout", () => {
  test("clears the session cookie", async () => {
    const app = createAuthApp();
    const res = await app.request("https://ui.example.com/logout", { method: "POST" }, testEnv());
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/session=;/);
  });
});
