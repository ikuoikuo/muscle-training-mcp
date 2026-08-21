import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createDb } from "./db/client";
import { buildMcpServer } from "./mcp/server";
import { createWebApp } from "./web-app";
import { enforceRateLimit, rateLimitKey } from "./middleware/rate-limit";
import { SUPPORTED_SCOPES, type AuthProps, type Env } from "./env";

export type { Env };

function buildAuthInfo(request: Request, props: AuthProps): AuthInfo {
  const authHeader = request.headers.get("authorization") ?? "";
  return {
    token: authHeader.replace(/^Bearer\s+/i, ""),
    clientId: "",
    scopes: props.scope,
    extra: { userId: props.userId, email: props.email },
  };
}

const apiHandler = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const props = (ctx as unknown as { props: AuthProps }).props;

    const limited = await enforceRateLimit(env.RATE_LIMITER, rateLimitKey(request, props?.userId));
    if (limited) return limited;

    const db = createDb(env.DB);
    const handler = createMcpHandler((rctx) => buildMcpServer(db, rctx.authInfo), {
      legacy: "stateless",
    });
    return handler.fetch(request, { authInfo: buildAuthInfo(request, props) });
  },
};

const defaultHandler = createWebApp();

const oauthProvider = new OAuthProvider<Env>({
  apiRoute: "/mcp",
  apiHandler,
  defaultHandler,

  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  clientRegistrationEndpoint: "/oauth/register",

  scopesSupported: [...SUPPORTED_SCOPES],

  resourceMetadata: {
    scopes_supported: [...SUPPORTED_SCOPES],
    resource_name: "筋トレ管理MCP",
  },
});

// OAuthProvider 401s unauthenticated/invalid-token requests to /mcp itself,
// without ever reaching apiHandler -- so enforceRateLimit inside apiHandler
// never sees them and they go uncounted. Wrap the whole provider in an IP-
// keyed outer limiter that runs before OAuthProvider does anything, so it
// also covers /.well-known/*, /oauth/token, /oauth/register, /authorize,
// /callback, and the SPA. This is on top of (not instead of) the user-keyed
// limiter inside apiHandler, hence the separate RATE_LIMITER_IP budget.
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    if (request.method === "POST" && new URL(request.url).pathname === "/oauth/register") {
      const limited = await enforceRateLimit(env.RATE_LIMITER_REGISTER, rateLimitKey(request));
      if (limited) return limited;
    }

    const limited = await enforceRateLimit(env.RATE_LIMITER_IP, rateLimitKey(request));
    if (limited) return limited;

    return oauthProvider.fetch(request, env, ctx);
  },
};
