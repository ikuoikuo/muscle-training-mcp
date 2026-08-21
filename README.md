# muscle-training-mcp

筋トレの記録を **チャット（Claude 等の AI クライアント）** と **スマホの Web UI** の両方から登録・参照できるサービス。

- リモート MCP サーバー（Streamable HTTP）を Cloudflare Workers 上で提供し、Claude のカスタムコネクタとして接続する
- 同じ Worker から スマホファーストの Web UI も配信する
- 招待制・マルチユーザー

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

`OAuthProvider` は未認証・無効トークンの `/mcp` リクエストを自前で 401 にして `apiHandler` を呼ばないため、`RATE_LIMITER`（ユーザー単位）だけでは未認証の連打が一切カウントされません。そこで `OAuthProvider` インスタンスの `fetch` を薄いラッパーで包み、外側で IP 単位の粗い制限（`RATE_LIMITER_IP`）をかけています。ラッパーは `/.well-known/*`・`/oauth/token`・`/oauth/register`・`/authorize`・`/callback`・SPA 配信もすべて経由するので、内側のユーザー単位の制限とは別バジェットにしています（招待者Aが使いすぎても招待者Bに影響しない分離を維持するため）。

`POST /oauth/register`（動的クライアント登録、RFC 7591）はログイン前のためユーザー単位のキーが作れず、正規のクライアントも一生に数回しか叩かないエンドポイントなので、`RATE_LIMITER_IP` よりさらに絞った専用の binding を用意しています。Rate Limiting binding の `period` は 10 か 60 秒しか選べない（本物の1時間ウィンドウは作れない）ため、"1時間に数回程度" は 60秒あたりの上限を低くすることで近似しています。

IP ベースの限界（CGNAT / VPN / 社内LAN で複数人が1つのIPに見える、IPv6 はアドレスを替えられる等）は認識のうえ、招待制・利用者1名という前提で「1箇所からの単純な連打を止める安価な下限」として割り切っています。

### プライバシー表記

Worker が返す独立ルート `GET /privacy`（`src/privacy-page.ts` + `src/oauth/authorize-app.ts`）として実装しています。SPA（PR #6）のツリーには触れていないので、SPA 側からは後で `/privacy` へリンクを張るだけで済みます。

削除依頼の窓口アドレスは `src/privacy-page.ts` の `DELETION_CONTACT` にプレースホルダを置いています。窓口として何を書くかは FUJ-663（親issue）で確認中です。

### アカウント削除（導線なし）

削除 UI は作らず、依頼ベースで対応します（プライバシー表記にもその旨を記載）。実際の削除は下記「ユーザーデータの削除手順」を参照してください。

## 運用手順

### 招待メールアドレスの追加

```sh
wrangler d1 execute muscle-training-mcp --remote \
  --command "INSERT INTO allowed_emails (email) VALUES ('user@example.com');"
```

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

招待自体も取り消す場合は、続けて `allowed_emails` からも削除します。

```sh
wrangler d1 execute muscle-training-mcp --remote \
  --command "DELETE FROM allowed_emails WHERE email = 'user@example.com';"
```

### カスタムコネクタの登録手順

**未確定。** スマホの Claude アプリからの実機登録確認が FUJ-664 で進行中です。結果が出たらこの節を実際の手順で埋めてください。
