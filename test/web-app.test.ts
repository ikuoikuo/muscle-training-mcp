import { describe, test, expect } from "vitest";
import { createWebApp } from "../src/web-app";
import { testEnv } from "./helpers/env";

const INDEX_HTML = "<!doctype html><title>筋トレ管理</title>";

// Mimics the Cloudflare static-assets layer we actually deploy against: it
// serves the document at "/", 307s /index.html -> / because of html_handling
// (auto-trailing-slash), and 404s everything it doesn't have.
function fakeAssets() {
  return {
    fetch: async (input: Request) => {
      const path = new URL(input.url).pathname;
      if (path === "/") return new Response(INDEX_HTML, { headers: { "content-type": "text/html" } });
      if (path === "/index.html") {
        return new Response(null, { status: 307, headers: { location: "/" } });
      }
      return new Response("not found", { status: 404 });
    },
  } as unknown as Fetcher;
}

describe("SPA fallback", () => {
  test.each([
    "/history",
    "/history/%E3%83%87%E3%82%A3%E3%83%83%E3%83%97%E3%82%B9",
    "/settings",
    // 旧 /setup ページ（Worker 側）は SPA の設定画面に移したので、共有済みの URL は
    // アセット層で 404 → index.html に落ちて React 側が受けるのが正しい。
    "/setup",
  ])(
    "serves the app document for the deep link %s instead of redirecting",
    async (path) => {
      const res = await createWebApp().request(
        `https://mcp.example.com${path}`,
        {},
        testEnv({ ASSETS: fakeAssets() }),
      );

      expect(res.status).toBe(200);
      expect(await res.text()).toBe(INDEX_HTML);
    },
  );

  test("does not swallow the OAuth or API routes", async () => {
    const app = createWebApp();
    const env = testEnv({ ASSETS: fakeAssets() });

    // /privacy is a real defaultHandler page, /api/* must answer as an API.
    const privacy = await app.request("https://mcp.example.com/privacy", {}, env);
    expect(privacy.status).toBe(200);
    expect(await privacy.text()).not.toBe(INDEX_HTML);

    const session = await app.request("https://mcp.example.com/api/auth/session", {}, env);
    expect(session.headers.get("content-type")).toContain("application/json");
  });
});
