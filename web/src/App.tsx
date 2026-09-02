import { Route, Routes } from "react-router-dom";
import { useSession } from "./hooks/useSession";
import { ExerciseHistory } from "./routes/ExerciseHistory";
import { History } from "./routes/History";
import { Login } from "./routes/Login";
import { Record } from "./routes/Record";
import { Settings } from "./routes/Settings";

export default function App() {
  const { loading, authenticated, user } = useSession();

  if (loading) {
    return <div className="app-shell" />;
  }

  if (!authenticated) {
    return <Login />;
  }

  return (
    <Routes>
      <Route path="/" element={<Record />} />
      <Route path="/history" element={<History />} />
      <Route path="/history/:exerciseName" element={<ExerciseHistory />} />
      <Route path="/settings" element={<Settings user={user} />} />
      {/* 以前 Worker が返していた /setup を共有済みなので、同じ画面に繋いでおく。 */}
      <Route path="/setup" element={<Settings user={user} />} />
    </Routes>
  );
}
