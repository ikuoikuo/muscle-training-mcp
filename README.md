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

`/mcp` に Cloudflare の Rate Limiting binding（`wrangler.toml` の `[[unsafe.bindings]]`, `type = "ratelimit"`, binding 名 `RATE_LIMITER`）を適用しています。招待制で利用者数が少ないため、キーはユーザー単位（OAuth の `userId`。未認証時は IP にフォールバック）で 60 秒あたり 30 回まで、というシンプルな設定にしています（`src/index.ts` の `apiHandler.fetch` 内）。Cloudflare 側のマネージドな仕組みだけで済むため、これで十分と判断しました。

判定ロジックは `src/middleware/rate-limit.ts` にフレームワーク非依存の関数として切り出してあります。**`/api/*`（PR #3）がマージされたら、Hono の `app.use` に以下の1行を足すだけで同じ制限を適用できます。**

```ts
import { enforceRateLimit, rateLimitKey } from "../middleware/rate-limit";

app.use("/api/*", async (c, next) => {
  const limited = await enforceRateLimit(c.env.RATE_LIMITER, rateLimitKey(c.req.raw, /* 認証済みなら userId */));
  if (limited) return limited;
  await next();
});
```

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
