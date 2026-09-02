import { useNavigate, useLocation } from "react-router-dom";

export function BottomTabBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const onRecord = location.pathname === "/";
  const onHistory = location.pathname.startsWith("/history");

  return (
    <div className="tabbar">
      <button className={`tab ${onRecord ? "active" : ""}`} onClick={() => navigate("/")}>
        <div className="dot">✚</div>記録
      </button>
      <button
        className={`tab ${onHistory ? "active" : ""}`}
        onClick={() => navigate("/history")}
      >
        <div className="dot">☰</div>履歴
      </button>
      {/* /setup は SPA のルートではなく Worker が返す独立ページ（src/setup-page.ts）なので、
          navigate ではなく通常のリンクで抜ける。 */}
      <a className="tab" href="/setup">
        <div className="dot">⚙</div>設定
      </a>
    </div>
  );
}
