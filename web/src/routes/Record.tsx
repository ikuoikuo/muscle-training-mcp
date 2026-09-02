import { useEffect, useState } from "react";
import { deleteSet, getLastValue, getToday, logSets } from "../api";
import { BottomTabBar } from "../components/BottomTabBar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ExercisePickerSheet } from "../components/ExercisePickerSheet";
import { PullToRefresh } from "../components/PullToRefresh";
import { Stepper } from "../components/Stepper";
import { formatWeight, todayJst } from "../format";
import type { Exercise, TodayEntry } from "../types";

const DEFAULT_WEIGHT_KG = 20;
const DEFAULT_REPS = 8;

export function Record() {
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [weightKg, setWeightKg] = useState(DEFAULT_WEIGHT_KG);
  const [reps, setReps] = useState(DEFAULT_REPS);
  const [today, setToday] = useState<TodayEntry[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<TodayEntry | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refreshToday();
  }, []);

  async function refreshToday() {
    setRefreshing(true);
    setRefreshError(null);
    try {
      const day = await getToday();
      setToday(day.entries);
    } catch {
      setRefreshError("再読み込みに失敗しました。通信状況を確認してもう一度お試しください。");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSelectExercise(ex: Exercise) {
    setExercise(ex);
    setShowPicker(false);
    setError(null);
    const isBodyweight = ex.equipment === "bodyweight";
    const result = await getLastValue(ex.name);
    if (result.status === "resolved" && result.lastValue) {
      if (!isBodyweight && result.lastValue.weightKg !== null) {
        setWeightKg(result.lastValue.weightKg);
      } else if (!isBodyweight) {
        setWeightKg(DEFAULT_WEIGHT_KG);
      }
      setReps(result.lastValue.reps);
    } else {
      setWeightKg(DEFAULT_WEIGHT_KG);
      setReps(DEFAULT_REPS);
    }
  }

  async function handleLogSet() {
    if (!exercise) return;
    setSubmitting(true);
    setError(null);
    const isBodyweight = exercise.equipment === "bodyweight";
    const result = await logSets({
      exercise: exercise.name,
      weightKg: isBodyweight ? null : weightKg,
      reps,
      sets: 1,
    });
    setSubmitting(false);
    if (result.status === "logged") {
      refreshToday();
    } else if (result.status === "ambiguous") {
      setError("種目名があいまいです。種目を選び直してください。");
    } else {
      setError("種目が見つかりませんでした。種目を選び直してください。");
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    await deleteSet(pendingDelete.id);
    setPendingDelete(null);
    refreshToday();
  }

  const isBodyweight = exercise?.equipment === "bodyweight";
  const dateLabel = todayJst().slice(5).replace("-", "/");

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="title">記録</div>
        <div className="sub">{dateLabel}・今日</div>
        <button
          className={`reload${refreshing ? " spinning" : ""}`}
          onClick={refreshToday}
          disabled={refreshing}
          aria-label="再読み込み"
        >
          ↻
        </button>
      </div>
      <PullToRefresh onRefresh={refreshToday}>
        <button className="field-btn" onClick={() => setShowPicker(true)}>
          {exercise ? exercise.name : "種目を選択"}
          <span className="chev">▾</span>
        </button>

        {exercise && (
          <>
            <div className="card">
              {isBodyweight ? (
                <div className="stepper-row">
                  <div className="stepper-label">重量</div>
                  <div className="bodyweight-note">体重</div>
                </div>
              ) : (
                <Stepper
                  label="重量 (kg・2.5刻み)"
                  value={weightKg}
                  step={2.5}
                  min={0}
                  unit="kg"
                  onChange={setWeightKg}
                />
              )}
              <Stepper label="レップ (1刻み)" value={reps} step={1} min={1} unit="回" onChange={setReps} />
            </div>

            {error && <div className="error-note">{error}</div>}

            <button className="btn-primary" onClick={handleLogSet} disabled={submitting}>
              ＋ セットを記録
            </button>
            <button className="btn-secondary" onClick={handleLogSet} disabled={submitting}>
              ⤾ 同じ内容で+1セット
            </button>
          </>
        )}

        {refreshError && <div className="error-note">{refreshError}</div>}

        <div className="section-label">今日のセット（{today.length}）</div>
        <div className="set-list">
          {today.map((entry) => (
            <div className="set-row" key={entry.id}>
              <span className="idx">{entry.setIndex}</span>
              <span className="name">{entry.exerciseName}</span>
              <span className="vals">
                {formatWeight(entry.weightKg)} × {entry.reps}回
              </span>
              <button className="trash" onClick={() => setPendingDelete(entry)} aria-label="削除">
                🗑
              </button>
            </div>
          ))}
          {today.length === 0 && <div className="empty-note">まだ記録がありません。</div>}
        </div>
      </PullToRefresh>
      <BottomTabBar />

      {showPicker && (
        <ExercisePickerSheet onSelect={handleSelectExercise} onClose={() => setShowPicker(false)} />
      )}
      {pendingDelete && (
        <ConfirmDialog
          message={`${pendingDelete.exerciseName ?? "この"} ${formatWeight(pendingDelete.weightKg)} × ${pendingDelete.reps}回 を削除しますか？`}
          onConfirm={handleConfirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
