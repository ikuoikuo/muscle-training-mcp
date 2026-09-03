import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { deleteSet, getRecentWorkouts } from "../api";
import { BottomTabBar } from "../components/BottomTabBar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EditSetSheet } from "../components/EditSetSheet";
import { PullToRefresh } from "../components/PullToRefresh";
import { formatDateJst, formatSetValue, todayJst } from "../format";
import type { TodayEntry, WorkoutDay } from "../types";

export type ExerciseGroup = {
  exerciseId: number;
  exerciseName: string;
  entries: TodayEntry[];
};

type SetTarget = {
  entry: TodayEntry;
  exerciseName: string;
  performedOn: string;
};

export function groupByExercise(entries: TodayEntry[]): ExerciseGroup[] {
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
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<SetTarget | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SetTarget | null>(null);
  const navigate = useNavigate();
  const today = todayJst();

  useEffect(() => {
    refresh();
  }, []);

  function refresh() {
    return getRecentWorkouts().then((res) => setDays(res.days));
  }

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    await deleteSet(pendingDelete.entry.id);
    setPendingDelete(null);
    refresh();
  }

  function handleEditSaved() {
    setEditing(null);
    refresh();
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="title">履歴</div>
      </div>
      <PullToRefresh onRefresh={refresh}>
        {days.map((day) => (
          <div key={day.performedOn}>
            <div className="date-header">
              {formatDateJst(day.performedOn)}
              {day.performedOn === today && <span className="today">今日</span>}
            </div>
            {groupByExercise(day.entries).map((group) => {
              const key = `${day.performedOn}::${group.exerciseId}`;
              const isOpen = expanded.has(key);
              const sortedEntries = group.entries.slice().sort((a, b) => a.setIndex - b.setIndex);
              return (
                <div className="history-group" key={group.exerciseId}>
                  <button className="history-row" onClick={() => toggle(key)}>
                    <div className="history-row-top">
                      <span className="ex-name">{group.exerciseName}</span>
                      <span className="chev">{isOpen ? "⌃" : "⌄"}</span>
                    </div>
                    <span className="sets">
                      {sortedEntries
                        .map((e) => formatSetValue(e.weightKg, e.reps, e.durationSec))
                        .join(", ")}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="history-panel">
                      <div className="set-list">
                        {sortedEntries.map((entry) => (
                          <div
                            className="set-row"
                            key={entry.id}
                            onClick={() =>
                              setEditing({
                                entry,
                                exerciseName: group.exerciseName,
                                performedOn: day.performedOn,
                              })
                            }
                          >
                            <span className="idx">{entry.setIndex}</span>
                            <span className="vals">
                              {formatSetValue(entry.weightKg, entry.reps, entry.durationSec)}
                            </span>
                            <button
                              className="trash"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPendingDelete({
                                  entry,
                                  exerciseName: group.exerciseName,
                                  performedOn: day.performedOn,
                                });
                              }}
                              aria-label="削除"
                            >
                              🗑
                            </button>
                          </div>
                        ))}
                        {sortedEntries.length === 0 && (
                          <div className="empty-note">この記録は既に削除されています</div>
                        )}
                      </div>
                      <button
                        className="history-link"
                        onClick={() => navigate(`/history/${encodeURIComponent(group.exerciseName)}`)}
                      >
                        全期間の記録を見る →
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {days.length === 0 && <div className="empty-note">まだ記録がありません。</div>}
      </PullToRefresh>
      <BottomTabBar />

      {editing && (
        <EditSetSheet
          entry={editing.entry}
          exerciseName={editing.exerciseName}
          performedOn={editing.performedOn}
          onSaved={handleEditSaved}
          onClose={() => setEditing(null)}
        />
      )}
      {pendingDelete && (
        <ConfirmDialog
          message={`${pendingDelete.exerciseName} ${formatSetValue(pendingDelete.entry.weightKg, pendingDelete.entry.reps, pendingDelete.entry.durationSec)}（${formatDateJst(pendingDelete.performedOn)}）を削除しますか？元に戻せません。`}
          onConfirm={handleConfirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
