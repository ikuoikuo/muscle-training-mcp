import { html } from "hono/html";
import { SUPPORTED_SCOPES, type SupportedScope } from "../env";

// clientName / redirectUri は攻撃者が登録したクライアントの自称値なので、
// html`` タグ付きテンプレートの補間経由でのみ出力する（自動エスケープされる）。
const SCOPE_LABELS: Record<SupportedScope, string> = {
  "workouts:read": "記録の読み取り",
  "workouts:write": "記録の書き込み・削除",
};

export function scopeLabels(scope: string[]): string[] {
  return SUPPORTED_SCOPES.filter((s) => scope.includes(s)).map((s) => SCOPE_LABELS[s]);
}

export function renderApprovalPage(opts: {
  clientName: string;
  redirectUri: string;
  scope: string[];
  email: string;
  ticket: string;
}) {
  const labels = scopeLabels(opts.scope);
  return html`<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>連携の確認 — 筋トレ管理MCP</title>
</head>
<body>
<h1>連携の確認</h1>
<p><strong>${opts.clientName}</strong> が、${opts.email} として次を要求しています。</p>
<ul>
${labels.map((label) => html`<li>${label}</li>`)}
</ul>
<p>リダイレクト先: <code>${opts.redirectUri}</code></p>
<p>見覚えのないアプリ名やリダイレクト先の場合は「許可しない」を選んでください。</p>
<form method="post" action="/oauth/approve">
<input type="hidden" name="ticket" value="${opts.ticket}">
<button type="submit" name="decision" value="approve">許可する</button>
<button type="submit" name="decision" value="deny">許可しない</button>
</form>
</body>
</html>
`;
}
