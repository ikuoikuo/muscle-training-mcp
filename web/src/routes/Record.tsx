import { useEffect, useRef, useState } from "react";
import { deleteSet, getDay, getLastValue, listExercises, logSets } from "../api";
import { BottomTabBar } from "../components/BottomTabBar";
import { EditSetSheet } from "../components/EditSetSheet";
import { ExercisePickerSheet } from "../components/ExercisePickerSheet";
import { PullToRefresh } from "../components/PullToRefresh";
import { Stepper } from "../components/Stepper";
import { WeightModeSegment } from "../components/WeightModeSegment";
import { DEFAULT_MODE_KG, modeFromWeightKg, weightKgFromMode, type WeightMode } from "../bodyweightMode";
import { formatDateJst, formatSetValue, minutesToDurationSec, secondsToMinutes, todayJst } from "../format";
import { loadLastExercise, saveLastExercise } from "../lastExercise";
import { snapToStep, weightStepKg } from "../weightStep";
import type { Exercise, TodayEntry } from "../types";
import { groupByExercise, type ExerciseGroup } from "./History";

const DEFAULT_WEIGHT_KG = 20;
const DEFAULT_REPS = 8;
const DEFAULT_DURATION_MIN = 1;

export function Record() {
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [weightKg, setWeightKg] = useState(DEFAULT_WEIGHT_KG);
  const [weightMode, setWeightMode] = useState<WeightMode>("body");
  const [modeKg, setModeKg] = useState(DEFAULT_MODE_KG);
  const [reps, setReps] = useState(DEFAULT_REPS);
  const [durationMin, setDurationMin] = useState(DEFAULT_DURATION_MIN);
  const [performedOn, setPerformedOn] = useState(todayJst());
  const [entries, setEntries] = useState<TodayEntry[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TodayEntry | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Bumped on every fetch so a slow response for a date the user has already moved away from
  // can't overwrite the list with the wrong day's sets.
  const requestId = useRef(0);

  useEffect(() => {
    refreshDay(performedOn);
  }, [performedOn]);

  // タブを移動して戻ってきたら、直前に選んでいた種目を選び直す（FUJ-798）。
  useEffect(() => {
    const saved = loadLastExercise(sessionStorage);
    if (saved) void handleSelectExercise(saved);
  }, []);

  async function refreshDay(date: string) {
    const id = ++requestId.current;
    setRefreshError(null);
    try {
      const day = await getDay(date);
      if (id === requestId.current) setEntries(day.entries);
    } catch {
      if (id === requestId.current) {
        setRefreshError("再読み込みに失敗しました。通信状況を確認してもう一度お試しください。");
      }
    }
  }

  async function handleSelectExercise(ex: Exercise) {
    setExercise(ex);
    saveLastExercise(ex, sessionStorage);
    setShowPicker(false);
    setError(null);
    const isBodyweight = ex.equipment === "bodyweight";
    const isDuration = ex.measure === "duration";
    const result = await getLastValue(ex.name);
    const lastValue = result.status === "resolved" ? result.lastValue : null;

    if (isDuration) {
      setDurationMin(
        lastValue?.durationSec != null ? secondsToMinutes(lastValue.durationSec) : DEFAULT_DURATION_MIN,
      );
      return;
    }
    if (isBodyweight) {
      const { mode, kg } = modeFromWeightKg(lastValue?.weightKg ?? null);
      setWeightMode(mode);
      setModeKg(kg);
      setReps(lastValue?.reps ?? DEFAULT_REPS);
      return;
    }
    setWeightKg(snapToStep(lastValue?.weightKg ?? DEFAULT_WEIGHT_KG, weightStepKg(ex.equipment)));
    setReps(lastValue?.reps ?? DEFAULT_REPS);
  }

  // 今日のセットの種目名（セット行以外）をタップしたら、その種目を記録対象に選ぶ（FUJ-796）。
  // TodayEntry は measure を持たないので、記録フォームが必要な Exercise を取り直す。
  async function handleSelectGroup(group: ExerciseGroup) {
    try {
      const ex = (await listExercises(group.exerciseName)).find((e) => e.id === group.exerciseId);
      if (!ex) throw new Error("exercise not found");
      await handleSelectExercise(ex);
    } catch {
      setRefreshError("種目を選べませんでした。「種目を選択」から選び直してください。");
    }
  }

  async function handleLogSet() {
    if (!exercise) return;
    setSubmitting(true);
    setError(null);
    const isBodyweight = exercise.equipment === "bodyweight";
    const isDuration = exercise.measure === "duration";
    const weightKgToSend = isDuration
      ? null
      : isBodyweight
        ? weightKgFromMode(weightMode, modeKg)
        : weightKg;
    const result = await logSets({
      exercise: exercise.name,
      weightKg: weightKgToSend,
      sets: 1,
      // Always sent rather than letting the server default to today, so the set lands on the day
      // the screen is showing even if JST rolls over while the screen stays open.
      performedOn,
      ...(isDuration ? { durationSec: minutesToDurationSec(durationMin) } : { reps }),
    });
    setSubmitting(false);
    if (result.status === "logged") {
      refreshDay(performedOn);
    } else if (result.status === "ambiguous") {
      setError("種目名があいまいです。種目を選び直してください。");
    } else {
      setError("種目が見つかりませんでした。種目を選び直してください。");
    }
  }

  function handleEditSaved() {
    setEditingEntry(null);
    refreshDay(performedOn);
  }

  const isBodyweight = exercise?.equipment === "bodyweight";
  const isDuration = exercise?.measure === "duration";
  const today = todayJst();
  const isToday = performedOn === today;

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="title">記録</div>
        <div className="sub">
          {formatDateJst(performedOn)}
          {isToday && "・今日"}
        </div>
      </div>
      <PullToRefresh onRefresh={() => refreshDay(performedOn)}>
        {showDatePicker ? (
          <label className="date-field">
            記録日
            <input
              type="date"
              value={performedOn}
              max={today}
              onChange={(e) => {
                // An empty value means the picker was cleared — keep the last valid date rather
                // than sending "" to the API.
                if (e.target.value) setPerformedOn(e.target.value);
              }}
            />
          </label>
        ) : (
          // 一度開いたら当日に戻っても閉じない。選択中の日付が見えなくなる方が、違う日に
          // 記録する誤操作のリスクを上げる（デザイナー指摘, FUJ-793）。
          <button type="button" className="history-link" onClick={() => setShowDatePicker(true)}>
            別の日に記録する
          </button>
        )}
        <button className="field-btn" onClick={() => setShowPicker(true)}>
          {exercise ? exercise.name : "種目を選択"}
          <span className="chev">▾</span>
        </button>

        {exercise && (
          <>
            <div className="card">
              {isDuration ? (
                <Stepper label="時間" value={durationMin} step={1} min={1} unit="分" onChange={setDurationMin} />
              ) : isBodyweight ? (
                <WeightModeSegment
                  mode={weightMode}
                  onModeChange={setWeightMode}
                  kg={modeKg}
                  onKgChange={setModeKg}
                />
              ) : (
                <Stepper
                  label="重量"
                  value={weightKg}
                  step={weightStepKg(exercise.equipment)}
                  min={0}
                  unit="kg"
                  onChange={setWeightKg}
                />
              )}
              {!isDuration && (
                <Stepper label="レップ" value={reps} step={1} min={1} unit="回" onChange={setReps} />
              )}
            </div>

            {error && <div className="error-note">{error}</div>}

            <button className="btn-primary btn-lg" onClick={handleLogSet} disabled={submitting}>
              ＋ セットを記録
            </button>
          </>
        )}

        {refreshError && <div className="error-note">{refreshError}</div>}

        <div className="section-label">
          {isToday ? "今日" : formatDateJst(performedOn)}のセット（{entries.length}）
        </div>
        <div className="set-list">
          {groupByExercise(entries).map((group) => {
            const sortedEntries = group.entries.slice().sort((a, b) => a.setIndex - b.setIndex);
            return (
              <div
                className={`set-group${exercise?.id === group.exerciseId ? " group-current" : ""}`}
                key={group.exerciseId}
              >
                <button
                  type="button"
                  className="group-header"
                  onClick={() => handleSelectGroup(group)}
                >
                  <span className="ex-name">{group.exerciseName}</span>
                </button>
                <div className="group-body">
                  {sortedEntries.map((entry) => (
                    // 行内の🗑を廃止して行全体が編集の入口になったので、div ではなく button に
                    // する（フォーカス・キーボード操作・スクリーンリーダーの role が付く）。
                    // 履歴画面の .set-row は中に🗑ボタンを持つため div のまま。
                    <button
                      type="button"
                      className="set-row"
                      key={entry.id}
                      onClick={() => setEditingEntry(entry)}
                    >
                      <span className="idx">{entry.setIndex}</span>
                      <span className="vals">
                        {formatSetValue(entry.weightKg, entry.reps, entry.durationSec)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {entries.length === 0 && <div className="empty-note">まだ記録がありません。</div>}
        </div>
      </PullToRefresh>
      <BottomTabBar />

      {showPicker && (
        <ExercisePickerSheet onSelect={handleSelectExercise} onClose={() => setShowPicker(false)} />
      )}
      {editingEntry && (
        <EditSetSheet
          entry={editingEntry}
          exerciseName={editingEntry.exerciseName ?? "(不明な種目)"}
          performedOn={performedOn}
          onSaved={handleEditSaved}
          onClose={() => setEditingEntry(null)}
          onDelete={() => deleteSet(editingEntry.id).then(() => refreshDay(performedOn))}
        />
      )}
    </div>
  );
}
