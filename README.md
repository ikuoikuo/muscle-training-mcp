# muscle-training-mcp

筋トレの記録を **チャット（Claude 等の AI クライアント）** と **スマホの Web UI** の両方から登録・参照できるサービス。

- リモート MCP サーバー（Streamable HTTP）を Cloudflare Workers 上で提供し、Claude のカスタムコネクタとして接続する
- 同じ Worker から スマホファーストの Web UI も配信する
- マルチユーザー。Google アカウントがあれば誰でも無料で登録できる（登録制限なし）

## スタック

| 領域 | 採用 |
|---|---|
| 言語 | TypeScript |
| 実行環境 | Cloudflare Workers |
| ルーティング | Hono |
| DB | Cloudflare D1（SQLite）+ Drizzle ORM |
| UI | React + Vite（SPA、Worker の static assets から配信） |
| MCP 認証 | OAuth 2.1（Worker が認可サーバー、上流 IdP は Google） |
| UI 認証 | Google ログイン |

## ドキュメント

- **[docs/design.md](docs/design.md) — 設計書。実装前に必読。**

仕様の決定経緯は Multica の issue `FUJ-663`（筋トレ管理MCPの仕様確認）にあります。設計書と issue が食い違う場合は設計書を正とし、疑問があれば FUJ-663 で確認してください。

## 開発

まだ実装は入っていません。作業は Multica のサブ issue（stage 1 から）に沿って進めます。

秘密情報（Google OAuth のクライアントシークレット等）は **リポジトリにコミットせず** `wrangler secret` で管理します。

### テストの実行

`npm test` を実行する前に一度 `npm run build:web` を実行してください（`wrangler.toml` の `assets.directory` が `./web/dist` を指しており、無いと vitest がテスト内容と無関係なエラーで起動前に落ちます）。`web/dist` が存在する限り再実行は不要です。

```sh
npm run build:web
npm test
```

## 公開前の最小対応（stage 5）

### レート制限

Cloudflare の Rate Limiting binding（`wrangler.toml` の `[[unsafe.bindings]]`, `type = "ratelimit"`）を3本使い分けています。判定ロジックは `src/middleware/rate-limit.ts` にフレームワーク非依存の関数として切り出してあり、どの binding でも同じ `enforceRateLimit` / `rateLimitKey` を使います。

| binding | 適用範囲 | キー | 上限 | 実装箇所 |
|---|---|---|---|---|
| `RATE_LIMITER` | `/mcp`（認証済み）・`/api/*` | ユーザー単位（OAuth の `userId` / session の `userId`。未認証時は IP） | 60秒に30回 | `src/index.ts` の `apiHandler.fetch`、`src/api/app.ts` |
| `RATE_LIMITER_IP` | 全ルート（`/mcp` の未認証リクエストを含む） | IP | 60秒に60回 | `src/index.ts` の default export（`OAuthProvider` インスタンスを薄くラップ） |
| `RATE_LIMITER_REGISTER` | `POST /oauth/register` | IP | 60秒に2回 | `src/index.ts` の default export |

`OAuthProvider` は未認証・無効トークンの `/mcp` リクエストを自前で 401 にして `apiHandler` を呼ばないため、`RATE_LIMITER`（ユーザー単位）だけでは未認証の連打が一切カウントされません。そこで `OAuthProvider` インスタンスの `fetch` を薄いラッパーで包み、外側で IP 単位の粗い制限（`RATE_LIMITER_IP`）をかけています。ラッパーは `/.well-known/*`・`/oauth/token`・`/oauth/register`・`/authorize`・`/callback`・SPA 配信もすべて経由するので、内側のユーザー単位の制限とは別バジェットにしています（利用者Aが使いすぎても利用者Bに影響しない分離を維持するため）。

`POST /oauth/register`（動的クライアント登録、RFC 7591）はログイン前のためユーザー単位のキーが作れず、正規のクライアントも一生に数回しか叩かないエンドポイントなので、`RATE_LIMITER_IP` よりさらに絞った専用の binding を用意しています。Rate Limiting binding の `period` は 10 か 60 秒しか選べない（本物の1時間ウィンドウは作れない）ため、"1時間に数回程度" は 60秒あたりの上限を低くすることで近似しています。

IP ベースの限界（CGNAT / VPN / 社内LAN で複数人が1つのIPに見える、IPv6 はアドレスを替えられる等）は認識のうえ、「1箇所からの単純な連打を止める安価な下限」として割り切っています。誰でも登録できる（FUJ-767）ので招待制の頃より前提は緩くなりましたが、D1 / Workers の無料枠を食い潰す規模の悪用が実際に来たら、ここではなく総ユーザー数の上限で対処します。

### OAuth 承認（同意）画面

`POST /oauth/register`（動的クライアント登録）は誰でも叩けるため、攻撃者が自分の `redirect_uri` で登録したクライアントに、招待済みユーザーの記録を読み書きできるトークンが渡ってしまう問題（FUJ-771）への対応です。`GET /callback`（`src/oauth/authorize-app.ts`）で Google ログインが終わった後、`OAUTH_KV` に `approved:<userId>:<clientId>` が無ければ即座にトークンを発行せず、クライアント名・`redirect_uri`・要求 scope・ログイン中の email を表示する承認画面を返します。「許可する」で `POST /oauth/approve` を叩くとその場でトークンを発行し、KV に承認済みを記録（TTL 180日）。以降の `/callback` はこの画面を出さず直結します。「許可しない」は `error=access_denied` で `redirect_uri` に戻り、トークンは発行しません。

画面と `POST /oauth/approve` の間は、`src/oauth/state.ts` の `signApprovalTicket`/`verifyApprovalTicket`（`signState`/`verifyState` と同じ HMAC 方式、`OAUTH_STATE_SECRET` 共用、有効期限10分）で署名した承認チケットを hidden フィールドで受け渡します。クライアント名・`redirect_uri` は攻撃者の自称値なので、`hono/html` の `html` タグ付きテンプレート（`src/oauth/approval-page.ts`）で必ずエスケープしています。

Web UI（SPA）のログイン（`src/api/auth.ts` の `/api/auth/google/*` + session cookie）はこの画面の対象外です。

### プライバシー表記

Worker が返す独立ルート `GET /privacy`（`src/privacy-page.ts` + `src/oauth/authorize-app.ts`）として実装しています。SPA（PR #6）のツリーには触れていないので、SPA 側からは後で `/privacy` へリンクを張るだけで済みます。

削除依頼の窓口アドレスは `src/privacy-page.ts` の `DELETION_CONTACT` にプレースホルダを置いています。窓口として何を書くかは FUJ-663（親issue）で確認中です。

### アカウント削除（導線なし）

削除 UI は作らず、依頼ベースで対応します（プライバシー表記にもその旨を記載）。実際の削除は下記「ユーザーデータの削除手順」を参照してください。

## 運用手順

### デプロイ（CI/CD）

`.github/workflows/ci.yml` の1本で完結します。

| トリガー | 動くジョブ |
|---|---|
| main への PR | `ci`（`build:web` → `typecheck` → `test`） |
| main への push（＝マージ） | `ci` → `deploy`（D1 マイグレーション適用 → `wrangler deploy`） |

`ci` が落ちたら `deploy` は動きません。main への push は run をキューさせるので、デプロイ同士が並走することもありません。

手動デプロイが必要なとき（CI が壊れている等）はローカルから同じ手順を叩きます。

```sh
npm run build:web
npx wrangler d1 migrations apply muscle-training-mcp --remote
npx wrangler deploy
```

#### 必要な GitHub Secrets

リポジトリの Settings → Secrets and variables → Actions に登録します。

| Secret | 必須 | 中身 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | 必須 | Cloudflare の API トークン。権限は **Workers Scripts: Edit** / **D1: Edit** / **Workers KV Storage: Edit** / **Account Settings: Read** |
| `CLOUDFLARE_ACCOUNT_ID` | 必須 | 対象アカウントの ID（Cloudflare ダッシュボードの URL に入っている32桁の16進値） |

`CLOUDFLARE_ACCOUNT_ID` はアカウントが1つでも省略できません。未設定だと wrangler が `/memberships` を叩いてアカウントを自動解決しようとしますが、このエンドポイントはユーザー単位の認証（グローバル API キー）専用で、スコープ付き API トークンでは必ず `Authentication failed (code: 9106)` になります。

`wrangler secret` で入れているアプリ側の秘密情報（`GOOGLE_CLIENT_SECRET` 等）は Worker に保存済みで、デプロイでは上書きされないため CI に渡す必要はありません。

#### 破壊的マイグレーションの注意

`deploy` はマイグレーションを当ててから Worker を差し替えます。カラム削除・リネームのような後方非互換な変更を1回のマージでやると、旧コードが新スキーマを見る一瞬が生まれます。その手の変更は「追加 → コード切り替え → 削除」に分けて別々のマージにしてください。

### ユーザーデータの削除

依頼を受けたら、対象ユーザーの記録・ユーザー追加種目・ユーザー行をこの順で削除します（`workout_sets` / `exercises` が `users.id` を参照しているため、先に外側から消します）。

```sh
wrangler d1 execute muscle-training-mcp --remote \
  --command "DELETE FROM workout_sets WHERE user_id = (SELECT id FROM users WHERE email = 'user@example.com');"
wrangler d1 execute muscle-training-mcp --remote \
  --command "DELETE FROM exercises WHERE user_id = (SELECT id FROM users WHERE email = 'user@example.com');"
wrangler d1 execute muscle-training-mcp --remote \
  --command "DELETE FROM users WHERE email = 'user@example.com';"
```

削除後も本人が Google でログインし直せば、新しいユーザー行が作られて再開できます（登録は開放されているため — FUJ-767）。

### カスタムコネクタの登録手順

利用者向けの案内は SPA の設定画面（タブバー「設定」→「接続方法」、`web/src/routes/Settings.tsx`）にあります。手順を直したいときは README ではなくそのファイルを編集してください（二重管理を避けるため、ここには書きません）。ログインが必要な画面なので、未ログインの相手に手順だけ渡す用途には使えません。

FUJ-664 の実機確認で判明した前提だけ残しておきます。

- 登録は claude.ai / Claude デスクトップから行う。コネクタは claude.ai の**アカウント単位**なので、一度 Web で追加すればスマホアプリの一覧にも出る（モバイルアプリから「追加」できるとは公式に明記がない）
- コネクタ側の OAuth Client ID / Secret 欄は空でよい。動的クライアント登録（RFC 7591）で本サーバーが発行する
