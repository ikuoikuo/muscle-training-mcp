import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getExerciseHistory } from "../api";
import { BottomTabBar } from "../components/BottomTabBar";
import { PullToRefresh } from "../components/PullToRefresh";
import { formatDateJst, formatDuration, formatWeight } from "../format";
import type { HistoryEntry } from "../types";

type WeightGroup = {
  weightKg: number | null;
  isDuration: boolean;
  bestValue: number;
  lastPerformedOn: string;
};

function groupByWeight(entries: HistoryEntry[]): WeightGroup[] {
  const map = new Map<string, WeightGroup>();
  for (const entry of entries) {
    const isDuration = entry.durationSec !== null;
    const value = isDuration ? (entry.durationSec as number) : entry.reps;
    const key = entry.weightKg === null ? "bodyweight" : String(entry.weightKg);
    const existing = map.get(key);
    if (existing) {
      existing.bestValue = Math.max(existing.bestValue, value);
      if (entry.performedOn > existing.lastPerformedOn) existing.lastPerformedOn = entry.performedOn;
    } else {
      map.set(key, { weightKg: entry.weightKg, isDuration, bestValue: value, lastPerformedOn: entry.performedOn });
    }
  }
  // weight_kg は補助（負）→体重（NULL≒0）→加重（正）の連続軸（docs/design.md §5.1）。
  return Array.from(map.values()).sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0));
}

function findRecentWeight(entries: HistoryEntry[]): number | null | undefined {
  if (entries.length === 0) return undefined;
  const latest = entries.reduce((best, e) => (e.performedOn > best.performedOn ? e : best), entries[0]);
  return latest.weightKg;
}

export function ExerciseHistory() {
  const { exerciseName = "" } = useParams();
  const navigate = useNavigate();
  const [groups, setGroups] = useState<WeightGroup[] | null>(null);
  const [recentWeight, setRecentWeight] = useState<number | null | undefined>(undefined);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(
    () =>
      getExerciseHistory(exerciseName).then((result) => {
        if (result.status === "resolved") {
          setGroups(groupByWeight(result.entries));
          setRecentWeight(findRecentWeight(result.entries));
          setNotFound(false);
        } else {
          setNotFound(true);
        }
      }),
    [exerciseName],
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="app-shell">
      <div className="topbar">
        <button className="back" onClick={() => navigate(-1)}>
          ←
        </button>
        <div className="title">{exerciseName}</div>
      </div>
      <PullToRefresh onRefresh={load}>
        {notFound && <div className="empty-note">履歴が見つかりませんでした。</div>}
        {groups?.map((group) => {
          const isRecent = group.weightKg === recentWeight;
          return (
            <div
              key={group.weightKg ?? "bodyweight"}
              className={`weight-row ${isRecent ? "best" : ""}`}
            >
              <span className="w">
                {formatWeight(group.weightKg)}
                {isRecent && <span className="badge-current">直近</span>}
              </span>
              <span className="meta">
                <span className="reps">
                  最高 {group.isDuration ? formatDuration(group.bestValue) : `${group.bestValue}回`}
                </span>
                <span className="date">{formatDateJst(group.lastPerformedOn)}</span>
              </span>
            </div>
          );
        })}
        {groups?.length === 0 && <div className="empty-note">まだ記録がありません。</div>}
      </PullToRefresh>
      <BottomTabBar />
    </div>
  );
}
