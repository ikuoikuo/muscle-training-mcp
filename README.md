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
