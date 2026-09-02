export function Login() {
  return (
    <div
      className="scroll"
      style={{ justifyContent: "center", alignItems: "stretch", padding: "0 28px", gap: 40, flex: 1 }}
    >
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 26, fontWeight: 800 }}>筋トレ管理</div>
        <div style={{ fontSize: 13, color: "var(--text-2)", marginTop: 8 }}>
          記録も参照も、これ一つで。
        </div>
      </div>
      <a className="btn-google" href="/api/auth/google/login">
        <span className="g-icon" />
        Google でログイン
      </a>
      <div style={{ textAlign: "center", fontSize: 11, color: "var(--text-3)", lineHeight: 1.6 }}>
        Google アカウントがあれば無料で使えます。
        <br />
        初回ログインでそのままアカウントが作られます。
      </div>
    </div>
  );
}
