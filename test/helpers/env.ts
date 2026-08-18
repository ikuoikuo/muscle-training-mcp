import { env } from "cloudflare:test";
import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../../src/env";

export const SESSION_SECRET = "test-session-secret";

export function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    OAUTH_KV: env.OAUTH_KV,
    OAUTH_PROVIDER: {} as OAuthHelpers,
    GOOGLE_CLIENT_ID: "google-client-id",
    GOOGLE_CLIENT_SECRET: "google-client-secret",
    OAUTH_STATE_SECRET: "test-state-secret",
    SESSION_SECRET,
    ...overrides,
  };
}
