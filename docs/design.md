# 筋トレ管理MCP 設計書

- 確定日: 2026-08-17
- 決定経緯: Multica issue `FUJ-663`（筋トレ管理MCPの仕様確認）
- この文書が仕様の正。実装中に矛盾や不足を見つけたら、勝手に判断せず `FUJ-663` で確認する。

---

## 1. 目的と受け入れ条件

チャットとスマホ Web UI の両方から筋トレ記録を登録・参照できるサービス。

**v1 完成の判定条件**（これが通った時点で v1 完成とする）:

1. スマホの Claude アプリで「ベンチ100kg 1回やった」と送ると、DB に記録が1行入る
2. 続けて「ベンチ100kg 何回できる？」と聞くと「1回」と返る
3. 上記の両方で「ベンチ」→「ベンチプレス」の**別名解決が効く**

これを自動テスト（ドメイン層 + MCP ツール層）で担保し、加えて実機の Claude アプリで手動確認する。

## 2. 確定事項

| 項目 | 決定 |
|---|---|
| 利用形態 | Web 公開・マルチユーザー・**招待制** |
| インフラ | Cloudflare |
| 記録項目 | 種目・重量・レップ・セット数**のみ** |
| v1 機能範囲 | 記録と参照だけ（分析・提案・グラフなし） |
| 種目マスタ | 主要種目プリセット + ユーザー追加可 + 別名解決 |
| 言語 | TypeScript |
| 単位 | **kg 固定**（lb 非対応） |
| タイムゾーン | **JST 固定** |
| MCP 必須クライアント | **スマホの Claude アプリ** |
| UI ログイン | **Google 一本** |

## 3. アーキテクチャ

Cloudflare Worker 1つに3つの入口を載せ、ドメインロジックを共有する。

```
Claude（スマホ/PC） ──(OAuth Bearer)────→ /mcp      ┐
スマホ Web UI       ──(Cookie セッション)→ /api/*   ├─→ ドメインロジック ─→ D1
ブラウザ            ──────────────────────→ /（SPA） ┘
```

- **MCP は stateless な Streamable HTTP で実装する。** ツール4つはいずれもセッション状態を持たないため Durable Objects は不要。無料枠と実装の両方が軽くなる。将来状態が必要になったら Cloudflare の `McpAgent`（DO ベース）へ載せ替える
- ドメインロジックは HTTP 層から切り離し、MCP ツールと UI API の両方が同じ関数を呼ぶ。ここにユニットテストを集約する
- UI は React + Vite の SPA。**スマホファースト**。PWA 化・オフライン対応は v1 対象外

## 4. 認証・認可

### 4.1 MCP: OAuth 2.1（必須）

**APIキー方式は使えない。** Anthropic のカスタムコネクタは OAuth 前提で、静的な APIキーやカスタムヘッダを入力する欄がない。MCP 仕様の authorization も OAuth 2.1 ベース。必須クライアントがスマホの Claude アプリである以上、OAuth を自前実装する。

Worker 自身が **OAuth 2.1 の認可サーバー兼リソースサーバー**になり、身元確認だけ Google に委譲する。

```
Claude → /mcp が 401（WWW-Authenticate に resource_metadata）
       → Protected Resource Metadata 取得 → 認可サーバーメタデータ取得
       → /authorize → ブラウザで Google ログイン → 招待リスト照合 → 同意
       → /token でアクセストークン + リフレッシュトークン
       → /mcp を Authorization: Bearer で利用（リフレッシュで永続）
```

**仕様上の必須要件**（省略不可）:

- `GET /.well-known/oauth-protected-resource` — Protected Resource Metadata（RFC9728）
- `GET /.well-known/oauth-authorization-server` — Authorization Server Metadata（RFC8414）。OIDC Discovery でも可
- `/authorize`、`/token` — PKCE 必須
- `resource` パラメータ（RFC8707）を認可・トークン両リクエストで受け取り、**トークンの audience が自サーバーであることを検証**する
- `/register` — 動的クライアント登録。現行ドラフトでは MAY かつ非推奨（Client ID Metadata Documents が推奨）だが、後方互換のため用意する
- **アクセストークンを URI クエリに入れてはならない**。必ず `Authorization` ヘッダ
- 自分の認可サーバーが発行したトークン以外を受け付けてはならない
- 401 / 403 / 400 を仕様どおりに返す

**スコープ**: `workouts:read` / `workouts:write` の2つだけ。

**実装方針**: Cloudflare のリモート MCP サーバー向け OAuth プロバイダライブラリの利用を第一候補とする。採用前に、上記の必須要件（特に RFC9728 / RFC8707 / audience 検証）を満たしているか最新版で確認する。満たさない部分は自前で補う。

### 4.2 Web UI: Google ログイン

Google ログイン1本。セッションは Cookie（HttpOnly / Secure / SameSite=Lax）。MCP と同じ Google 連携を使い回す。

### 4.3 招待制

Google ログイン直後に `allowed_emails` を照合し、**未招待なら認可を拒否**する。MCP 接続と UI ログインが同じ関門を通るので、招待管理は1か所で済む。

v1 は管理画面を作らない。`wrangler d1 execute` で直接 INSERT する運用とする。

### 4.4 APIキー

**v1 スコープ外。** スマホの Claude アプリでは使えず、Web UI は Cookie セッションで足りるため出番がない。将来 Claude Code など貼り付け型クライアントから使いたくなったら、テーブルと発行画面を追加する。

## 5. データモデル

```sql
users          (id, email UNIQUE, name, created_at)
allowed_emails (email PK, invited_at)
exercises      (id, user_id NULL, name, aliases JSON, body_part, equipment, created_at)
               -- user_id が NULL ならプリセット、値が入っていればそのユーザーの追加種目
workout_sets   (id, user_id, exercise_id, performed_on DATE, weight_kg REAL,
                reps INTEGER, set_index INTEGER, created_at)
oauth_clients / oauth_tokens  -- OAuth 用。採用ライブラリの想定スキーマに合わせる
```

**インデックス**

- `workout_sets (user_id, exercise_id, weight_kg)` — 受け入れ条件2の照会がこれ1本で効く
- `workout_sets (user_id, performed_on)` — 履歴一覧用

**設計判断（変更する場合は FUJ-663 で確認）**

- **`sessions` テーブルを作らない。** 記録項目が種目・重量・レップ・セット数だけなので、`workout_sets` が `performed_on` を持てば「1回のトレーニング」は日付でグルーピングして導出できる
- **「3セット」は3行として保存する**（`set_index` = 1, 2, 3）。`sets` を1カラムにすると「100kg×5,4,3」のようにセットごとにレップが違うケースを表現できない。MCP ツール側で `sets: 3` のショートハンドを受けて3行に展開する
- `set_index` は `(user_id, exercise_id, performed_on)` の中での 1 始まりの連番
- `weight_kg` は REAL（0.5kg 刻みを許容）
- `performed_on` は **JST の暦日**。UTC 変換で日付がずれないよう注意する

## 6. MCP ツール（4つ）

書き込み1 + 読み取り3。「記録と参照だけ」なので分析系は入れない。

### `log_sets` — 記録

| 引数 | 型 | 必須 | 説明 |
|---|---|---|---|
| `exercise` | string | ○ | 種目名または別名 |
| `weight_kg` | number | ○ | 重量（kg） |
| `reps` | number \| number[] | ○ | 配列ならセットごとのレップ数 |
| `sets` | number | — | 既定 1。`reps` が数値のとき何セット行ったか。`reps` が配列なら無視 |
| `performed_on` | string | — | `YYYY-MM-DD`。既定は JST の今日 |

返り値: 登録件数、解決された種目の正規名、その重量での自己最高レップ数（更新されたかどうかも）。

### `get_exercise_history` — 種目の履歴

| 引数 | 型 | 必須 | 説明 |
|---|---|---|---|
| `exercise` | string | ○ | 種目名または別名 |
| `weight_kg` | number | — | 指定時はその重量に絞る |
| `limit` | number | — | 既定 20 |

返り値: 直近の記録リスト。`weight_kg` 指定時は **その重量での最高レップ数**と直近実施日を含める（受け入れ条件2がこれで満たされる）。

### `get_recent_workouts` — 直近の記録

| 引数 | 型 | 必須 | 説明 |
|---|---|---|---|
| `days` | number | — | 既定 7 |
| `limit` | number | — | 既定 50 |

返り値: 日付ごとにグルーピングした記録。

### `list_exercises` — 種目一覧

| 引数 | 型 | 必須 | 説明 |
|---|---|---|---|
| `query` | string | — | 部分一致で絞り込み |

返り値: id、正規名、別名、部位、器具。

### 別名解決ルール

次の順に試す。

1. 正規名の完全一致
2. 別名の完全一致
3. 正規化（全角→半角、大文字→小文字、空白除去）した上での完全一致
4. 前方一致
5. 部分一致

**複数候補に当たった場合は登録せず、候補一覧を返して確認を促す。** 誤った種目に記録してしまう方が、一手間かかるより悪い。

## 7. Web UI（v1）

| 画面 | 内容 |
|---|---|
| ログイン | Google ボタン1つ |
| 記録入力 | 種目選択 → 重量・レップをステッパーで入力 → 「+1セット」。**前回値をプリフィル** |
| 履歴 | 日付別のリスト |
| 種目別履歴 | 重量ごとの最高レップ |

**グラフは v1 対象外**（「記録と参照だけ」を素直に取ると数値リストで足りる）。

スマホの縦画面を基準に設計する。片手で、ジムで、素早く入力できることを優先する。

## 8. v1 でやらないこと

体重・体脂肪率、RPE / RIR、インターバル、有酸素・時間計測種目（プランク等）、メモ欄、推定1RM・週間ボリューム等の分析、グラフ、次回メニュー提案、オフライン対応 / PWA、lb 対応、既存データ移行、APIキー発行、招待管理画面。

**勝手に足さない。** 必要になったら FUJ-663 で相談する。

## 9. 実装順序

未知は「スマホの Claude アプリから本当に繋がるか」の1点だけなので、UI より先にそこを潰す。

| stage | 担当 | 内容 |
|---|---|---|
| 1 | バックエンド | D1 スキーマ、種目プリセット投入、ドメインロジック（テスト付き） |
| 1 | デザイナー | スマホ UI の画面設計（stage 1 と並行） |
| 2 | バックエンド | OAuth 2.1 認可サーバー → `/mcp` を保護 → **実機の Claude アプリで受け入れ条件を通す** |
| 3 | バックエンド | UI 用 API（Google ログイン + Cookie セッション） |
| 4 | フロントエンド | React SPA（stage 1 の画面設計と stage 3 の API を前提にする） |
| 5 | バックエンド | 公開前の最小対応 |

## 10. 公開前の最小対応（stage 5）

招待制なので軽く済ませる。

- 簡易レート制限（IP / ユーザー単位）
- プライバシー表記1ページ（Google ログインでメールアドレスを預かる旨）
- アカウント削除は導線を作らず依頼ベース

## 11. 運用上の注意

- 秘密情報（Google OAuth のクライアントシークレット等）は**コミットしない**。`wrangler secret` で管理する
- D1 の無料枠で当面足りる見込み。逼迫したら FUJ-663 で相談する
- カスタムコネクタは Free プランでも1つまで使えるため、招待する相手のプランは問わない
- サーバーは公開到達可能である必要がある（Cloudflare Workers なら満たす）
- コネクタの**登録**は claude.ai / Claude Desktop から行う想定。モバイルアプリから登録できるとは公式に明記されていないため、stage 2 で実機確認する
