import { describe, test, expect } from "vitest";
import { createApiApp } from "../../src/api/app";
import { testEnv } from "../helpers/env";

describe("/api/* rate limiting", () => {
  test("allows requests up to the shared RATE_LIMITER budget", async () => {
    const app = createApiApp();
    const env = testEnv();
    const ip = "203.0.113.11";

    const res = await app.request(
      "https://mcp.example.com/exercises",
      { headers: { "cf-connecting-ip": ip } },
      env,
    );

    // Not rate-limited: falls through to requireSession, which 401s.
    expect(res.status).toBe(401);
  });

  test("returns 429 once an IP exceeds the RATE_LIMITER budget", async () => {
    const app = createApiApp();
    const env = testEnv();
    const ip = "203.0.113.12";
    const request = () =>
      app.request("https://mcp.example.com/exercises", { headers: { "cf-connecting-ip": ip } }, env);

    let last: Response | undefined;
    for (let i = 0; i < 31; i++) {
      last = await request();
    }

    expect(last!.status).toBe(429);
  });

  test("keys authenticated requests on the session's user id, not IP", async () => {
    const app = createApiApp();
    const env = testEnv();
    const ip = "203.0.113.13";
    const { createSessionToken } = await import("../../src/session");
    const token = await createSessionToken(env.SESSION_SECRET, { userId: 999, email: "me@example.com" });

    const res = await app.request(
      "https://mcp.example.com/exercises",
      { headers: { "cf-connecting-ip": ip, cookie: `session=${token}` } },
      env,
    );

    // Authenticated and not rate-limited: reaches the real handler.
    expect(res.status).toBe(200);
  });
});
