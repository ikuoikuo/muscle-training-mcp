import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";

export type Env = {
  DB: D1Database;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  OAUTH_STATE_SECRET: string;
  SESSION_SECRET: string;
  RATE_LIMITER: RateLimit;
  RATE_LIMITER_IP: RateLimit;
  RATE_LIMITER_REGISTER: RateLimit;
};

export const SUPPORTED_SCOPES = ["workouts:read", "workouts:write"] as const;
export type SupportedScope = (typeof SUPPORTED_SCOPES)[number];

export type AuthProps = {
  userId: number;
  email: string;
  scope: SupportedScope[];
};
