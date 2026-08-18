import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createDb } from "./db/client";
import { buildMcpServer } from "./mcp/server";
import { createAuthorizeApp } from "./oauth/authorize-app";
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

const defaultHandler = createAuthorizeApp();

export default new OAuthProvider<Env>({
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
