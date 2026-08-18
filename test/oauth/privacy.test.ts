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

  // FUJ-663: /privacy は認証なしで全世界から読めるので、窓口欄に生のメール
  // アドレスを載せない方針。未確定プレースホルダの流出もここで止める。
  test("never exposes an email address or an unresolved placeholder", async () => {
    const app = createAuthorizeApp();
    const body = await (await app.request("https://mcp.example.com/privacy")).text();

    expect(body).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    expect(body).not.toMatch(/未確定|TODO|プレースホルダ/);
    expect(body).toContain("招待をお受け取りになった連絡経路");
  });
});
