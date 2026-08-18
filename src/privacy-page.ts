// TODO(FUJ-663): 削除依頼の窓口アドレスは未確定。プレースホルダを置き換えたら
// この定数だけ直せば /privacy ページに反映される。
const DELETION_CONTACT = "(窓口アドレス未確定 — FUJ-663 で確認中)";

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
<p>データの削除は依頼ベースで対応します。削除をご希望の場合は次の窓口までご連絡ください。</p>
<p>${DELETION_CONTACT}</p>
</body>
</html>
`;
