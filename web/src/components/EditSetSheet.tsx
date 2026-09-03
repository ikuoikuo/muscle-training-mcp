import { useState } from "react";
import { updateSet } from "../api";
import {
  keepsWeightUnchanged,
  modeFromWeightKg,
  weightKgFromMode,
  type WeightMode,
} from "../bodyweightMode";
import { formatDateJst, formatDuration, minutesToDurationSec, secondsToMinutes } from "../format";
import { Stepper } from "./Stepper";
import { WeightModeSegment } from "./WeightModeSegment";
import { weightStepKg, weightStepLabel } from "../weightStep";
import type { TodayEntry } from "../types";

type Props = {
  entry: TodayEntry;
  exerciseName: string;
  performedOn: string;
  onSaved: () => void;
  onClose: () => void;
};

export function EditSetSheet({ entry, exerciseName, performedOn, onSaved, onClose }: Props) {
  const isDuration = entry.durationSec !== null;
  const isBodyweight = entry.equipment === "bodyweight";
  const keepWeight = keepsWeightUnchanged(entry.equipment, entry.weightKg);
  const initialMode = modeFromWeightKg(entry.weightKg);
  const [weightKg, setWeightKg] = useState(entry.weightKg ?? 0);
  const [weightMode, setWeightMode] = useState<WeightMode>(initialMode.mode);
  const [modeKg, setModeKg] = useState(initialMode.kg);
  const [reps, setReps] = useState(entry.reps);
  const [durationMin, setDurationMin] = useState(
    entry.durationSec !== null ? secondsToMinutes(entry.durationSec) : 1,
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSubmitting(true);
    setError(null);
    try {
      const input = isDuration
        ? { durationSec: minutesToDurationSec(durationMin) }
        : isBodyweight
          ? { weightKg: weightKgFromMode(weightMode, modeKg), reps }
          : keepWeight
            ? { reps }
            : { weightKg, reps };
      const result = await updateSet(entry.id, input);
      if (result.status === "updated") {
        onSaved();
        return;
      }
      setError("この記録は既に削除されています");
    } catch {
      setError("保存に失敗しました。もう一度お試しください");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="sheet-overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-title">セットを編集</div>
        <div className="sheet-subtitle">
          {exerciseName}・{formatDateJst(performedOn)}
        </div>

        {isDuration ? (
          <>
            <div className="stepper-row">
              <div className="stepper-label">現在の記録</div>
              <div className="bodyweight-note">{formatDuration(entry.durationSec ?? 0)}</div>
            </div>
            <Stepper
              label="時間 (分刻み)"
              value={durationMin}
              step={1}
              min={1}
              unit="分"
              onChange={setDurationMin}
            />
          </>
        ) : isBodyweight ? (
          <WeightModeSegment
            mode={weightMode}
            onModeChange={setWeightMode}
            kg={modeKg}
            onKgChange={setModeKg}
          />
        ) : keepWeight ? (
          <div className="stepper-row">
            <div className="stepper-label">重量</div>
            <div className="bodyweight-note">なし</div>
          </div>
        ) : (
          <Stepper
            label={weightStepLabel(entry.equipment)}
            value={weightKg}
            step={weightStepKg(entry.equipment)}
            min={0}
            unit="kg"
            onChange={setWeightKg}
          />
        )}
        {!isDuration && (
          <Stepper label="レップ (1刻み)" value={reps} step={1} min={1} unit="回" onChange={setReps} />
        )}

        {error && <div className="error-note">{error}</div>}

        <button className="btn-primary" onClick={handleSave} disabled={submitting}>
          保存する
        </button>
        <button className="btn-plain" onClick={onClose} disabled={submitting}>
          キャンセル
        </button>
      </div>
    </div>
  );
}
