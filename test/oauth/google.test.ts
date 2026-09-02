import { describe, test, expect, vi } from "vitest";
import {
  buildGoogleAuthorizeUrl,
  exchangeGoogleCode,
  fetchGoogleUser,
} from "../../src/oauth/google";

const config = {
  clientId: "google-client-id",
  clientSecret: "google-client-secret",
  redirectUri: "https://mcp.example.com/callback",
};

describe("buildGoogleAuthorizeUrl", () => {
  test("includes client id, redirect uri, and state", () => {
    const url = new URL(buildGoogleAuthorizeUrl(config, "the-state"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("client_id")).toBe(config.clientId);
    expect(url.searchParams.get("redirect_uri")).toBe(config.redirectUri);
    expect(url.searchParams.get("state")).toBe("the-state");
    expect(url.searchParams.get("response_type")).toBe("code");
  });
});

describe("exchangeGoogleCode", () => {
  test("posts the code and returns the access token", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ access_token: "google-access-token" }), { status: 200 }),
    );
    const token = await exchangeGoogleCode(config, "auth-code", fetchImpl as unknown as typeof fetch);
    expect(token).toBe("google-access-token");
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://oauth2.googleapis.com/token",
      expect.objectContaining({ method: "POST" }),
    );
  });

  test("throws when Google returns a non-OK response", async () => {
    const fetchImpl = vi.fn(async () => new Response("bad", { status: 400 }));
    await expect(
      exchangeGoogleCode(config, "auth-code", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow();
  });
});

describe("fetchGoogleUser", () => {
  test("returns email and sub from userinfo when email_verified is true", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({ email: "a@example.com", sub: "123", email_verified: true }),
        { status: 200 },
      ),
    );
    const user = await fetchGoogleUser("access-token", fetchImpl as unknown as typeof fetch);
    expect(user).toEqual({ email: "a@example.com", sub: "123" });
  });

  test("throws when the userinfo request fails", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 401 }));
    await expect(
      fetchGoogleUser("bad-token", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow();
  });

  test("throws when email_verified is false (open registration must not trust an unverified email)", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({ email: "a@example.com", sub: "123", email_verified: false }),
        { status: 200 },
      ),
    );
    await expect(
      fetchGoogleUser("access-token", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow();
  });

  test("throws when email_verified is omitted", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ email: "a@example.com", sub: "123" }), { status: 200 }),
    );
    await expect(
      fetchGoogleUser("access-token", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow();
  });
});
