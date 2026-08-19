import { env } from "cloudflare:test";
import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../../src/env";

export const SESSION_SECRET = "test-session-secret";

const fakeAssets = {
  fetch: async () => new Response("not found", { status: 404 }),
} as unknown as Fetcher;

export function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    OAUTH_KV: env.OAUTH_KV,
    OAUTH_PROVIDER: {} as OAuthHelpers,
    ASSETS: fakeAssets,
    GOOGLE_CLIENT_ID: "google-client-id",
    GOOGLE_CLIENT_SECRET: "google-client-secret",
    OAUTH_STATE_SECRET: "test-state-secret",
    SESSION_SECRET,
    RATE_LIMITER: env.RATE_LIMITER,
    RATE_LIMITER_IP: env.RATE_LIMITER_IP,
    RATE_LIMITER_REGISTER: env.RATE_LIMITER_REGISTER,
    ...overrides,
  };
}
