import { McpServer } from "@modelcontextprotocol/server";
import type { AuthInfo } from "@modelcontextprotocol/server";
import type { Db } from "../db/client";
import { registerTools } from "./tools";

export function buildMcpServer(db: Db, authInfo: AuthInfo | undefined): McpServer {
  const server = new McpServer({
    name: "muscle-training-mcp",
    version: "1.0.0",
  });
  registerTools(server, db, authInfo);
  return server;
}
