import { describe, test, expect } from "vitest";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import worker from "../src/index";
import { testEnv } from "./helpers/env";

const fakeAssets = {
  fetch: async () => new Response("not found", { status: 404 }),
} as unknown as Fetcher;

async function send(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(request, testEnv({ ASSETS: fakeAssets }), ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

describe("outer IP rate limit (wraps the whole OAuthProvider export)", () => {
  test("does not block a lone unauthenticated /mcp request", async () => {
    const res = await send(
      new Request("https://mcp.example.com/mcp", {
        method: "POST",
        headers: { "cf-connecting-ip": "198.51.100.21" },
      }),
    );

    // Unauthenticated: OAuthProvider itself 401s, but it must be reached
    // (i.e. not swallowed by our wrapper) rather than short-circuited.
    expect(res.status).toBe(401);
  });

  test("returns 429 once an IP exceeds RATE_LIMITER_IP, even though the inner per-user limiter never sees unauthenticated /mcp requests", async () => {
    const ip = "198.51.100.22";
    const request = () =>
      send(
        new Request("https://mcp.example.com/mcp", {
          method: "POST",
          headers: { "cf-connecting-ip": ip },
        }),
      );

    let last: Response | undefined;
    for (let i = 0; i < 61; i++) {
      last = await request();
    }

    expect(last!.status).toBe(429);
  });

  test("still serves the SPA once an unrelated IP's /mcp budget is exhausted", async () => {
    const res = await send(
      new Request("https://mcp.example.com/privacy", {
        headers: { "cf-connecting-ip": "198.51.100.23" },
      }),
    );

    expect(res.status).toBe(200);
  });
});

describe("POST /oauth/register rate limit", () => {
  test("returns 429 once an IP exceeds the tighter RATE_LIMITER_REGISTER budget", async () => {
    const ip = "198.51.100.24";
    const request = () =>
      send(
        new Request("https://mcp.example.com/oauth/register", {
          method: "POST",
          headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
          body: JSON.stringify({ redirect_uris: ["https://client.example.com/callback"] }),
        }),
      );

    let last: Response | undefined;
    for (let i = 0; i < 5; i++) {
      last = await request();
    }

    expect(last!.status).toBe(429);
  });

  test("a registration burst from one IP does not consume another IP's budget", async () => {
    const res = await send(
      new Request("https://mcp.example.com/oauth/register", {
        method: "POST",
        headers: { "cf-connecting-ip": "198.51.100.25", "content-type": "application/json" },
        body: JSON.stringify({ redirect_uris: ["https://client.example.com/callback"] }),
      }),
    );

    expect(res.status).not.toBe(429);
  });
});
