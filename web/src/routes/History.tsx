import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getRecentWorkouts } from "../api";
import { BottomTabBar } from "../components/BottomTabBar";
import { formatDateJst, formatWeight, todayJst } from "../format";
import type { TodayEntry, WorkoutDay } from "../types";

type ExerciseGroup = {
  exerciseId: number;
  exerciseName: string;
  entries: TodayEntry[];
};

function groupByExercise(entries: TodayEntry[]): ExerciseGroup[] {
  const map = new Map<number, ExerciseGroup>();
  for (const entry of entries) {
    const existing = map.get(entry.exerciseId);
    if (existing) {
      existing.entries.push(entry);
    } else {
      map.set(entry.exerciseId, {
        exerciseId: entry.exerciseId,
        exerciseName: entry.exerciseName ?? "(不明な種目)",
        entries: [entry],
      });
    }
  }
  return Array.from(map.values());
}

export function History() {
  const [days, setDays] = useState<WorkoutDay[]>([]);
  const navigate = useNavigate();
  const today = todayJst();

  useEffect(() => {
    getRecentWorkouts().then((res) => setDays(res.days));
  }, []);

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="title">履歴</div>
      </div>
      <div className="scroll">
        {days.map((day) => (
          <div key={day.performedOn}>
            <div className="date-header">
              {formatDateJst(day.performedOn)}
              {day.performedOn === today && <span className="today">今日</span>}
            </div>
            {groupByExercise(day.entries).map((group) => (
              <button
                key={group.exerciseId}
                className="history-row"
                onClick={() => navigate(`/history/${encodeURIComponent(group.exerciseName)}`)}
              >
                <span className="ex-name">{group.exerciseName}</span>
                <span className="sets">
                  {group.entries
                    .slice()
                    .sort((a, b) => a.setIndex - b.setIndex)
                    .map((e) => `${formatWeight(e.weightKg)}×${e.reps}`)
                    .join(", ")}
                </span>
              </button>
            ))}
          </div>
        ))}
        {days.length === 0 && <div className="empty-note">まだ記録がありません。</div>}
      </div>
      <BottomTabBar />
    </div>
  );
}
