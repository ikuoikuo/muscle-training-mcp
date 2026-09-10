import { useState } from "react";
import { BottomTabBar } from "../components/BottomTabBar";
import type { SessionUser } from "../types";

export function Settings({ user }: { user?: SessionUser }) {
  // MCP の URL は開いているドメインから組み立てる（デプロイ先が変わっても貼る URL がずれない）。
  const mcpUrl = `${window.location.origin}/mcp`;

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="title">設定</div>
      </div>
      <div className="scroll">
        <Account user={user} />
        <ConnectGuide mcpUrl={mcpUrl} />
      </div>
      <BottomTabBar />
    </div>
  );
}

function Account({ user }: { user?: SessionUser }) {
  return (
    <>
      <div className="section-label">ログイン中のユーザー</div>
      <div className="card">
        <div className="account-email">{user?.email ?? "—"}</div>
      </div>
      <div className="prose">
        <p>
          記録はこのアカウントに紐づいて保存されます。Claude から登録した記録とこの画面の記録は同じものです。
        </p>
      </div>
    </>
  );
}

function ConnectGuide({ mcpUrl }: { mcpUrl: string }) {
  return (
    <div className="prose">
      <p>
        Claude をこのサービスに繋ぐと、チャットから「ベンチプレス80kg 5回やった」と話しかけるだけで記録できます。お使いの Google アカウントでそのまま接続できます。
      </p>

      {/* 手順の実演。音声はなく字幕だけで進むので、無音のまま見られる。 */}
      <video src="/claude-connector-guide.mp4" controls muted playsInline preload="metadata" />

      <h2>1. コネクタの URL</h2>
      <pre>{mcpUrl}</pre>
      <CopyButton text={mcpUrl} />

      <h2>2. claude.ai で追加する</h2>
      <p>
        登録は <strong>claude.ai（ブラウザ）または Claude デスクトップアプリ</strong>から行います。
      </p>
      <ol>
        <li>claude.ai を開き、<strong>設定 → コネクタ</strong>（Settings → Connectors）を開く</li>
        <li><strong>カスタムコネクタを追加</strong>を選ぶ</li>
        <li>URL の欄に上記の URL を貼る</li>
        <li>
          <strong>OAuth Client ID / Client Secret の欄は空のまま</strong>にする（本サーバーが自動発行します）
        </li>
        <li>
          「接続」を押すと Google ログインに移るので、<strong>記録に使う Google アカウント</strong>でログインする
        </li>
      </ol>

      <h2>3. 動作確認</h2>
      <p>Claude に話しかけて、次の2つが返れば接続できています。</p>
      <ul>
        <li>「ベンチプレス80kg 5回やった」 → 記録された旨が返る</li>
        <li>「ベンチプレス80kg 何回できる？」 → 「5回」と返る</li>
      </ul>

      <details>
        <summary>うまくいかないとき・スマホでの利用について</summary>

        <h2>スマホの Claude アプリで使う</h2>
        <p>
          スマホ側で改めて追加する必要はありません。コネクタは claude.ai の<strong>アカウント単位</strong>で登録されるため、同じアカウントでアプリにログインすればコネクタ一覧に出てきます（会話ごとに ON にする操作が必要な場合があります）。
        </p>
        <p>無料プランでもカスタムコネクタは1つまで使えるので、プランの変更は不要です。</p>

        <h2>うまくいかないとき</h2>
        <ul>
          <li>
            <strong>ログインが 403 で止まる</strong> — Google アカウントのメールアドレスが未確認の場合だけ拒否されます。Google 側でアドレスの確認を済ませてからログインし直してください。
          </li>
          <li>
            <strong>スマホのコネクタ一覧に出てこない</strong> — claude.ai と同じアカウントでログインしているか確認し、上記2の手順を claude.ai（ブラウザ）から行ってください。
          </li>
        </ul>
      </details>

      <p>
        <a href="/privacy">プライバシーについて</a>
      </p>
    </div>
  );
}

// URL は手で選択しづらいので、ボタン一発でコピーできるようにする。
// 結果はボタン自身のラベルで返す（トーストの仕組みはまだ無いため）。
function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "error">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("error");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button type="button" className="btn-secondary" onClick={copy}>
      {state === "done" ? "コピーしました" : state === "error" ? "コピーできませんでした" : "URL をコピー"}
    </button>
  );
}
