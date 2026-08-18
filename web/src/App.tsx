import { Route, Routes } from "react-router-dom";
import { useSession } from "./hooks/useSession";
import { ExerciseHistory } from "./routes/ExerciseHistory";
import { History } from "./routes/History";
import { Login } from "./routes/Login";
import { Record } from "./routes/Record";

export default function App() {
  const { loading, authenticated } = useSession();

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
    </Routes>
  );
}
