import { describe, test, expect } from "vitest";
import { createAuthorizeApp } from "../../src/oauth/authorize-app";

describe("GET /privacy", () => {
  test("serves an HTML page describing data collection and deletion", async () => {
    const app = createAuthorizeApp();
    const res = await app.request("https://mcp.example.com/privacy");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");

    const body = await res.text();
    expect(body).toContain("メールアドレス");
    expect(body).toContain("トレーニング記録");
    expect(body).toContain("削除");
  });
});
