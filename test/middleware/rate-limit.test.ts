import { describe, test, expect } from "vitest";
import { enforceRateLimit, rateLimitKey, type RateLimiter } from "../../src/middleware/rate-limit";

function fakeLimiter(success: boolean): RateLimiter {
  return { limit: async () => ({ success }) };
}

describe("rateLimitKey", () => {
  test("keys on the user id when the request is authenticated", () => {
    const request = new Request("https://mcp.example.com/mcp");
    expect(rateLimitKey(request, 42)).toBe("user:42");
  });

  test("falls back to the source IP when there is no user id", () => {
    const request = new Request("https://mcp.example.com/mcp", {
      headers: { "cf-connecting-ip": "203.0.113.5" },
    });
    expect(rateLimitKey(request)).toBe("ip:203.0.113.5");
  });

  test("falls back to a literal 'unknown' IP when the header is missing", () => {
    const request = new Request("https://mcp.example.com/mcp");
    expect(rateLimitKey(request)).toBe("ip:unknown");
  });
});

describe("enforceRateLimit", () => {
  test("passes through when the limiter allows the request", async () => {
    const result = await enforceRateLimit(fakeLimiter(true), "user:1");
    expect(result).toBeNull();
  });

  test("returns a 429 when the limiter rejects the request", async () => {
    const result = await enforceRateLimit(fakeLimiter(false), "user:1");
    expect(result?.status).toBe(429);
  });
});
