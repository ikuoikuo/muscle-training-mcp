// FUJ-663 で確定: 窓口にメールアドレスは載せない。/privacy は defaultHandler 側の
// ルートなので認証なしで全世界から読める。載せられる候補はログイン identity 兼
// allowed_emails のアドレス自体で、公開すると管理者アカウントが露出するうえ、
// 利用者は招待制で全員が運営者への直接の連絡経路を持っているため、公開しても
// 削除依頼の届きやすさは上がらない。
//
// 前提が変わる条件: 普段の連絡手段がない第三者を招待する場合。そのときは個人
// アドレスではなく専用のエイリアスを用意してここに書く。
const DELETION_CONTACT =
  "利用者は運営者と直接連絡が取れる方に限られるため、削除をご希望の場合は、" +
  "招待をお受け取りになった連絡経路で運営者までお知らせください。";

export const PRIVACY_PAGE = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>プライバシーについて — 筋トレ管理MCP</title>
</head>
<body>
<h1>プライバシーについて</h1>
<p>本サービスは招待制のトレーニング記録サービスです。以下の情報を取得・保存します。</p>
<ul>
<li>Google ログインを通じて、メールアドレスを本人確認・招待照合のために保管します。</li>
<li>チャット（MCP）または Web UI から登録されたトレーニング記録（種目・重量・レップ・セット数・日付）を保存します。</li>
</ul>
<p>データの削除は依頼ベースで対応します。</p>
<p>${DELETION_CONTACT}</p>
</body>
</html>
`;
