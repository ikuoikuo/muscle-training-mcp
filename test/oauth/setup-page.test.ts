import { describe, test, expect } from "vitest";
import { createAuthorizeApp } from "../../src/oauth/authorize-app";

describe("GET /setup", () => {
  test("guides Claude connector setup with the MCP URL of the host it was served from", async () => {
    const app = createAuthorizeApp();
    const res = await app.request("https://mcp.example.com/setup");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");

    const body = await res.text();
    expect(body).toContain("https://mcp.example.com/mcp");
    expect(body).toContain("コネクタ");
  });

  // /privacy と同じ理由（認証なしで全世界から読める）。招待者のアドレスは載せない。
  test("never exposes an email address", async () => {
    const app = createAuthorizeApp();
    const body = await (await app.request("https://mcp.example.com/setup")).text();

    expect(body).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  });
});
