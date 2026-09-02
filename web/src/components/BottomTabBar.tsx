import { useNavigate, useLocation } from "react-router-dom";

export function BottomTabBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const onRecord = location.pathname === "/";
  const onHistory = location.pathname.startsWith("/history");
  const onSettings = location.pathname.startsWith("/settings") || location.pathname === "/setup";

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
      <button
        className={`tab ${onSettings ? "active" : ""}`}
        onClick={() => navigate("/settings")}
      >
        <div className="dot">⚙</div>設定
      </button>
    </div>
  );
}
