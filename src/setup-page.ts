// FUJ-760: Claude のカスタムコネクタとして本サーバーを繋ぐ手順の案内ページ。
// /privacy と同じく defaultHandler 側の独立ルートなので認証なしで読める（招待の
// 関門は allowed_emails 側なので、手順を公開しても接続できるのは招待者のみ）。
//
// 手順の出典は FUJ-664 の実機確認結果:
//   - コネクタ登録は claude.ai / デスクトップで行う。モバイルアプリから「追加」
//     できるとは公式に明記がなく、登録は claude.ai のアカウント単位なので、
//     一度 Web で追加すればスマホアプリの一覧にも出る。
//   - Client ID / Secret 欄は空でよい（動的クライアント登録 RFC 7591 に対応）。
// MCP の URL はデプロイ先で変わるのでリクエストの origin から組み立てる。
export function setupPage(origin: string): string {
  const mcpUrl = `${origin}/mcp`;
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Claude との接続方法 — 筋トレ管理MCP</title>
<style>
body { font-family: system-ui, sans-serif; line-height: 1.7; margin: 0 auto; padding: 24px 16px 64px; max-width: 42rem; }
code { background: #f2f2f2; padding: 2px 4px; border-radius: 4px; word-break: break-all; }
/* 貼り付け用の URL がスマホ幅（390px 程度）でも横スクロールなしに全部読めるよう、
   pre のまま折り返す。ここは目で見て選択・コピーする値なので、隠れる方が困る。 */
pre { background: #f2f2f2; padding: 12px; border-radius: 8px; white-space: pre-wrap; word-break: break-all; }
pre code { background: none; padding: 0; }
h2 { margin-top: 2rem; font-size: 1.1rem; }
</style>
</head>
<body>
<!-- タブバーの「設定」からここに来ると SPA を抜けるので、戻る導線を置いておく。 -->
<p><a href="/">← アプリに戻る</a></p>
<h1>Claude との接続方法</h1>
<p>Claude をこのサービスに繋ぐと、チャットから「ベンチプレス80kg 5回やった」と話しかけるだけで記録できます。招待制のため、接続できるのは招待済みの Google アカウントのみです。</p>

<h2>1. コネクタの URL</h2>
<pre><code>${mcpUrl}</code></pre>

<h2>2. claude.ai で追加する</h2>
<p>登録は <strong>claude.ai（ブラウザ）または Claude デスクトップアプリ</strong>から行います。</p>
<ol>
<li>claude.ai を開き、<strong>設定 → コネクタ</strong>（Settings → Connectors）を開く</li>
<li><strong>カスタムコネクタを追加</strong>を選ぶ</li>
<li>URL の欄に上記の URL を貼る</li>
<li><strong>OAuth Client ID / Client Secret の欄は空のまま</strong>にする（本サーバーが自動発行します）</li>
<li>「接続」を押すと Google ログインに移るので、<strong>招待を受け取った Google アカウント</strong>でログインする</li>
</ol>
<p>無料プランでもカスタムコネクタは1つまで使えるので、プランの変更は不要です。</p>

<h2>3. スマホの Claude アプリで使う</h2>
<p>スマホ側で改めて追加する必要はありません。コネクタは claude.ai の<strong>アカウント単位</strong>で登録されるため、同じアカウントでアプリにログインすればコネクタ一覧に出てきます（会話ごとに ON にする操作が必要な場合があります）。</p>

<h2>4. 動作確認</h2>
<p>Claude に話しかけて、次の2つが返れば接続できています。</p>
<ul>
<li>「ベンチプレス80kg 5回やった」 → 記録された旨が返る</li>
<li>「ベンチプレス80kg 何回できる？」 → 「5回」と返る</li>
</ul>
<p>記録はこのサイトの Web UI からも確認・編集できます。</p>

<h2>うまくいかないとき</h2>
<ul>
<li><strong>「このメールアドレスは招待されていません。」と出る</strong> — Google ログインで使ったアカウントが招待対象と違います。招待を受け取ったアドレスでログインし直してください。</li>
<li><strong>スマホのコネクタ一覧に出てこない</strong> — claude.ai と同じアカウントでログインしているか確認し、上記2の手順を claude.ai（ブラウザ）から行ってください。</li>
</ul>

<p><a href="/privacy">プライバシーについて</a></p>
</body>
</html>
`;
}
