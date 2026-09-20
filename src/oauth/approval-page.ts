import { html } from "hono/html";
import { SUPPORTED_SCOPES, type SupportedScope } from "../env";

// clientName は登録クライアントの自称値なので、html`` タグ付きテンプレートの
// 補間経由でのみ出力する（自動エスケープされる）。
const SCOPE_DETAILS: Record<SupportedScope, { title: string; description: string }> = {
  "workouts:read": {
    title: "記録を読み取る",
    description: "ワークアウトとセットの履歴を確認できます",
  },
  "workouts:write": {
    title: "記録を追加・更新する",
    description: "ワークアウトとセットを作成・削除できます",
  },
};

export function scopeLabels(scope: string[]): string[] {
  return SUPPORTED_SCOPES.filter((value) => scope.includes(value)).map(
    (value) => SCOPE_DETAILS[value].title,
  );
}

export function renderApprovalPage(opts: {
  clientName: string;
  redirectUri: string;
  scope: string[];
  email: string;
  ticket: string;
}) {
  const scopes = SUPPORTED_SCOPES.filter((value) => opts.scope.includes(value)).map(
    (value) => SCOPE_DETAILS[value],
  );

  return html`<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>連携の確認 — 筋トレ管理MCP</title>
<style>
:root{--bg:#fff;--surface:#f4f5f7;--border:#e2e4e8;--text-1:#1a1d21;--text-2:#6b7280;--text-3:#9ca3af;--primary:#0891b2;--primary-bg:#e5f6fa;--primary-text:#0e7490;--radius-m:14px;--sp-2:8px;--sp-3:12px;--sp-4:16px;--sp-5:24px;--sp-6:32px}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text-1);font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic",sans-serif}
.bar{height:58px;padding:0 var(--sp-5);display:flex;align-items:center;gap:var(--sp-2);border-bottom:1px solid var(--border);font-size:17px;font-weight:700}
.mark{width:28px;height:28px;border-radius:9px;background:var(--primary-bg);color:var(--primary-text);display:grid;place-items:center;font-size:15px}
main{max-width:430px;margin:auto;padding:var(--sp-6) var(--sp-5)}
.eyebrow{margin:0 0 10px;color:var(--primary-text);font-size:12px;font-weight:700}
h1{margin:0 0 var(--sp-3);font-size:26px;line-height:1.25;letter-spacing:-.035em}
.copy{margin:0;color:var(--text-2);font-size:14px;line-height:1.65}
.identity{margin-top:var(--sp-5);padding:var(--sp-4);background:var(--surface);border-radius:var(--radius-m)}
.identity small{display:block;color:var(--text-2);font-size:11px;margin-bottom:4px}
.identity strong{font-size:17px;overflow-wrap:anywhere}
.account{display:flex;align-items:center;gap:var(--sp-2);margin-top:14px;color:var(--text-2);font-size:12px;overflow-wrap:anywhere}
.avatar{display:grid;place-items:center;width:24px;height:24px;flex:none;border-radius:50%;color:#fff;background:#637381;font-size:11px}
.scope{display:flex;gap:var(--sp-3);padding:14px 0;border-bottom:1px solid var(--border)}
.scope.first{margin-top:var(--sp-4);border-top:1px solid var(--border)}
.scope-icon{width:24px;height:24px;flex:none;border-radius:50%;display:grid;place-items:center;background:var(--primary-bg);color:var(--primary-text);font-size:13px}
.scope strong{display:block;font-size:14px;margin-bottom:3px}
.scope span{color:var(--text-2);font-size:12px;line-height:1.45}
.actions{display:grid;gap:10px;margin-top:var(--sp-5)}
button{min-height:52px;border-radius:var(--radius-m);padding:0 var(--sp-4);font:700 15px inherit;cursor:pointer}
.approve{color:#fff;background:var(--primary-text);border:0}
.deny{color:var(--text-1);background:#fff;border:1px solid var(--border)}
.footer{margin:var(--sp-4) 0 0;color:var(--text-2);font-size:11px;text-align:center;line-height:1.55}
</style>
</head>
<body>
<header class="bar"><span class="mark" aria-hidden="true">✚</span>筋トレ管理MCP</header>
<main>
<p class="eyebrow">外部アプリとの連携</p>
<h1>このアプリを<br>連携しますか？</h1>
<p class="copy">許可すると、アプリは下記の範囲で筋トレ記録にアクセスできます。</p>
<section class="identity">
<small>連携を要求しているアプリ</small>
<strong>${opts.clientName}</strong>
<div class="account"><span class="avatar" aria-hidden="true">A</span>${opts.email} としてログイン中</div>
</section>
${scopes.map(
  (scope, index) => html`<div class="scope${index === 0 ? " first" : ""}">
<span class="scope-icon" aria-hidden="true">●</span>
<div><strong>${scope.title}</strong><span>${scope.description}</span></div>
</div>`,
)}
<form class="actions" method="post" action="/oauth/approve">
<input type="hidden" name="ticket" value="${opts.ticket}">
<button class="approve" type="submit" name="decision" value="approve">許可する</button>
<button class="deny" type="submit" name="decision" value="deny">許可しない</button>
</form>
<p class="footer">見覚えのないアプリ名の場合は、許可しないでください。</p>
</main>
</body>
</html>
`;
}
