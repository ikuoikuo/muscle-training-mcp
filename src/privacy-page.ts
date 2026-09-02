// FUJ-663 で確定: 窓口にメールアドレスは載せない。/privacy は defaultHandler 側の
// ルートなので認証なしで全世界から読める。載せられる候補は運営者のログイン
// identity そのもので、公開すると管理者アカウントが露出する。
//
// FUJ-767 で招待制を外したため、FUJ-663 が前提にしていた「利用者は全員が運営者への
// 連絡経路を持っている」は成立しなくなった。代わりに Google 同意画面のサポート連絡先
// （本番公開に必須なので必ず存在する）を案内している。専用のエイリアスを用意できたら
// 個人アドレスではなくそれをここに直書きするのが本来の形。
const DELETION_CONTACT =
  "削除をご希望の場合は、ログイン時の Google 同意画面に表示されるサポート連絡先まで" +
  "お知らせください。";

export const PRIVACY_PAGE = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>プライバシーについて — 筋トレ管理MCP</title>
</head>
<body>
<h1>プライバシーについて</h1>
<p>本サービスは Google アカウントで無料で利用できるトレーニング記録サービスです。以下の情報を取得・保存します。</p>
<ul>
<li>Google ログインを通じて、メールアドレスを本人確認とアカウントの識別のために保管します。</li>
<li>チャット（MCP）または Web UI から登録されたトレーニング記録（種目・重量・レップ・セット数・日付）を保存します。</li>
</ul>
<p>データの削除は依頼ベースで対応します。</p>
<p>${DELETION_CONTACT}</p>
</body>
</html>
`;
