import { describe, expect, test } from "vitest";
import { renderApprovalPage } from "../../src/oauth/approval-page";

describe("renderApprovalPage", () => {
  test("shows the requesting app, signed-in account, and requested permissions without the redirect URI", () => {
    const page = String(
      renderApprovalPage({
        clientName: "Claude",
        redirectUri: "https://client.example.com/callback",
        scope: ["workouts:read", "workouts:write"],
        email: "alex@example.com",
        ticket: "signed-ticket",
      }),
    );

    expect(page).toContain("このアプリを");
    expect(page).toContain("連携しますか？");
    expect(page).toContain("Claude");
    expect(page).toContain("alex@example.com としてログイン中");
    expect(page).toContain("記録を読み取る");
    expect(page).toContain("ワークアウトとセットの履歴を確認できます");
    expect(page).toContain("記録を追加・更新する");
    expect(page).toContain("ワークアウトとセットを作成・削除できます");
    expect(page).not.toContain("https://client.example.com/callback");
  });

  test("renders only permissions requested by the client", () => {
    const page = String(
      renderApprovalPage({
        clientName: "Read-only client",
        redirectUri: "https://client.example.com/callback",
        scope: ["workouts:read"],
        email: "alex@example.com",
        ticket: "signed-ticket",
      }),
    );

    expect(page).toContain("記録を読み取る");
    expect(page).not.toContain("記録を追加・更新する");
  });
});
