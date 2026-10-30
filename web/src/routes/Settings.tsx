import { useState } from "react";
import { BottomTabBar } from "../components/BottomTabBar";
import type { SessionUser } from "../types";

// コネクタの追加画面（claude.ai）。Claude のアプリ内からは追加できないので、直接ここへ送る。
const CONNECTORS_URL = "https://claude.ai/settings/connectors";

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
          記録はこのアカウントに紐づいて保存されます。Claude や Muse から登録した記録とこの画面の記録は同じものです。
        </p>
      </div>
    </>
  );
}

// 接続先のクライアント（Muse / Claude）をトグルで切り替え、選んだ方の手順だけを見せる。
function ConnectGuide({ mcpUrl }: { mcpUrl: string }) {
  const [client, setClient] = useState<"muse" | "claude">("muse");

  return (
    <>
      <div className="section-label">AI チャットと接続する</div>
      <div className="segment">
        <button
          type="button"
          className={client === "muse" ? "active" : ""}
          onClick={() => setClient("muse")}
        >
          Muse で接続
        </button>
        <button
          type="button"
          className={client === "claude" ? "active" : ""}
          onClick={() => setClient("claude")}
        >
          Claude で接続
        </button>
      </div>
      {client === "muse" ? (
        <MuseConnectGuide mcpUrl={mcpUrl} />
      ) : (
        <ClaudeConnectGuide mcpUrl={mcpUrl} />
      )}
      <div className="prose">
        <p>
          <a href="/privacy">プライバシーについて</a>
        </p>
      </div>
    </>
  );
}

function MuseConnectGuide({ mcpUrl }: { mcpUrl: string }) {
  return (
    <div className="prose">
      <p>
        Muse（パーソナル AI エージェント）からもこのサービスに繋げます。設定画面での登録作業はなく、チャットで頼むだけです。
      </p>

      <ol>
        <li>
          Muse とのチャットで、次のプロンプトをそのまま送る
          <pre>{`この MCP サーバーに接続して：${mcpUrl}`}</pre>
          <CopyButton text={`この MCP サーバーに接続して：${mcpUrl}`} label="プロンプトをコピー" />
        </li>
        <li>
          あとは Muse の案内に従って、ブラウザでログインとスコープの承認をすれば接続完了
        </li>
      </ol>

      <h2>動作確認</h2>
      <p>Muse に話しかけて、次の2つが返れば接続できています。</p>
      <ul>
        <li>「ベンチプレス80kg 5回やった」 → 記録された旨が返る</li>
        <li>「ベンチプレス80kg 何回できる？」 → 「5回」と返る</li>
      </ul>
    </div>
  );
}

function ClaudeConnectGuide({ mcpUrl }: { mcpUrl: string }) {
  return (
    <div className="prose">
      <p>
        Claude をこのサービスに繋ぐと、チャットから「ベンチプレス80kg 5回やった」と話しかけるだけで記録できます。お使いの Google アカウントでそのまま接続できます。
      </p>

      <p className="notice">
        <strong>追加作業は claude.ai（ブラウザ）で行います。</strong>
        Claude のスマホアプリの中にはコネクタを追加する画面がありません。下のボタンから claude.ai の設定画面を開いてください。追加が終われば、スマホアプリからも使えます。
      </p>

      <a className="btn-primary" href={CONNECTORS_URL} target="_blank" rel="noreferrer">
        claude.ai のコネクタ設定を開く
      </a>

      <h2>動画で手順を見る</h2>
      <p>
        claude.ai でコネクタを追加して接続するまでの実際の操作です（音声なし・字幕のみ。1分ほど）。
      </p>
      {/* 手順の実演。音声はなく字幕だけで進むので、無音のまま見られる。 */}
      <video src="/claude-connector-guide.mp4" controls muted playsInline preload="metadata" />

      <h2>手順1. この URL をコピーする</h2>
      <pre>{mcpUrl}</pre>
      <CopyButton text={mcpUrl} />

      <h2>手順2. claude.ai でコネクタを追加する</h2>
      <ol>
        <li>
          claude.ai（ブラウザ）で <strong>設定 → コネクタ</strong>（Settings → Connectors）を開く
        </li>
        <li><strong>カスタムコネクタを追加</strong>を選ぶ</li>
        <li>URL の欄に手順1の URL を貼る</li>
        <li>
          <strong>OAuth Client ID / Client Secret の欄は空のまま</strong>にする（本サーバーが自動発行します）
        </li>
        <li>
          「接続」を押すと Google ログインに移るので、<strong>記録に使う Google アカウント</strong>でログインする
        </li>
      </ol>

      <h2>手順3. 動作確認</h2>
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
            <strong>スマホアプリに追加ボタンが見つからない</strong> — アプリからは追加できません。claude.ai をブラウザで開いて手順2を行ってください（スマホのブラウザでも構いません）。
          </li>
          <li>
            <strong>ログインが 403 で止まる</strong> — Google アカウントのメールアドレスが未確認の場合だけ拒否されます。Google 側でアドレスの確認を済ませてからログインし直してください。
          </li>
          <li>
            <strong>スマホのコネクタ一覧に出てこない</strong> — claude.ai と同じアカウントでログインしているか確認し、手順2を claude.ai（ブラウザ）から行ってください。
          </li>
        </ul>
      </details>
    </div>
  );
}

// URL は手で選択しづらいので、ボタン一発でコピーできるようにする。
// 結果はボタン自身のラベルで返す（トーストの仕組みはまだ無いため）。
function CopyButton({ text, label = "URL をコピー" }: { text: string; label?: string }) {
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
      {state === "done" ? "コピーしました" : state === "error" ? "コピーできませんでした" : label}
    </button>
  );
}
