import { useState } from "react";
import { BottomTabBar } from "../components/BottomTabBar";
import type { SessionUser } from "../types";

type Tab = "account" | "connect";

export function Settings({ user }: { user?: SessionUser }) {
  const [tab, setTab] = useState<Tab>("account");
  // MCP の URL は開いているドメインから組み立てる（デプロイ先が変わっても貼る URL がずれない）。
  const mcpUrl = `${window.location.origin}/mcp`;

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="title">設定</div>
      </div>
      <div className="segmented">
        <button
          className={`segment ${tab === "account" ? "active" : ""}`}
          onClick={() => setTab("account")}
        >
          アカウント
        </button>
        <button
          className={`segment ${tab === "connect" ? "active" : ""}`}
          onClick={() => setTab("connect")}
        >
          接続方法
        </button>
      </div>
      <div className="scroll">
        {tab === "account" ? <Account user={user} /> : <ConnectGuide mcpUrl={mcpUrl} />}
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
        Claude をこのサービスに繋ぐと、チャットから「ベンチプレス80kg 5回やった」と話しかけるだけで記録できます。招待制のため、接続できるのは招待済みの Google アカウントのみです。
      </p>

      <h2>1. コネクタの URL</h2>
      <pre>{mcpUrl}</pre>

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
          「接続」を押すと Google ログインに移るので、<strong>招待を受け取った Google アカウント</strong>でログインする
        </li>
      </ol>
      <p>無料プランでもカスタムコネクタは1つまで使えるので、プランの変更は不要です。</p>

      <h2>3. スマホの Claude アプリで使う</h2>
      <p>
        スマホ側で改めて追加する必要はありません。コネクタは claude.ai の<strong>アカウント単位</strong>で登録されるため、同じアカウントでアプリにログインすればコネクタ一覧に出てきます（会話ごとに ON にする操作が必要な場合があります）。
      </p>

      <h2>4. 動作確認</h2>
      <p>Claude に話しかけて、次の2つが返れば接続できています。</p>
      <ul>
        <li>「ベンチプレス80kg 5回やった」 → 記録された旨が返る</li>
        <li>「ベンチプレス80kg 何回できる？」 → 「5回」と返る</li>
      </ul>

      <h2>うまくいかないとき</h2>
      <ul>
        <li>
          <strong>「このメールアドレスは招待されていません。」と出る</strong> — Google ログインで使ったアカウントが招待対象と違います。招待を受け取ったアドレスでログインし直してください。
        </li>
        <li>
          <strong>スマホのコネクタ一覧に出てこない</strong> — claude.ai と同じアカウントでログインしているか確認し、上記2の手順を claude.ai（ブラウザ）から行ってください。
        </li>
      </ul>

      <p>
        <a href="/privacy">プライバシーについて</a>
      </p>
    </div>
  );
}
