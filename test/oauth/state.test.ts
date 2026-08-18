import { describe, test, expect } from "vitest";
import { signState, verifyState } from "../../src/oauth/state";
import type { AuthRequest } from "@cloudflare/workers-oauth-provider";

const sampleAuthRequest: AuthRequest = {
  responseType: "code",
  clientId: "client-123",
  redirectUri: "https://client.example.com/callback",
  scope: ["workouts:read"],
  state: "client-state",
  codeChallenge: "challenge",
  codeChallengeMethod: "S256",
};

describe("oauth state signing", () => {
  test("round-trips the encoded AuthRequest and browserNonce", async () => {
    const state = await signState("secret", sampleAuthRequest, "browser-nonce");
    const decoded = await verifyState("secret", state);
    expect(decoded).toEqual({ authRequest: sampleAuthRequest, browserNonce: "browser-nonce" });
  });

  test("rejects a tampered payload", async () => {
    const state = await signState("secret", sampleAuthRequest, "browser-nonce");
    const [payload, sig] = state.split(".");
    const tampered = `${payload}x.${sig}`;
    await expect(verifyState("secret", tampered)).rejects.toThrow();
  });

  test("rejects a signature produced with a different secret", async () => {
    const state = await signState("secret-a", sampleAuthRequest, "browser-nonce");
    await expect(verifyState("secret-b", state)).rejects.toThrow();
  });

  test("rejects a malformed state string", async () => {
    await expect(verifyState("secret", "not-a-valid-state")).rejects.toThrow();
  });

  test("rejects an expired state", async () => {
    const state = await signState("secret", sampleAuthRequest, "browser-nonce");
    await expect(verifyState("secret", state, -1)).rejects.toThrow();
  });
});
