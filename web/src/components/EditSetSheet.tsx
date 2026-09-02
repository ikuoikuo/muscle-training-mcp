import { useState } from "react";
import { updateSet } from "../api";
import { formatDateJst } from "../format";
import { Stepper } from "./Stepper";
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
  const isBodyweight = entry.weightKg === null;
  const [weightKg, setWeightKg] = useState(entry.weightKg ?? 0);
  const [reps, setReps] = useState(entry.reps);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSubmitting(true);
    setError(null);
    try {
      const result = await updateSet(entry.id, isBodyweight ? { reps } : { weightKg, reps });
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

        {isBodyweight ? (
          <div className="stepper-row">
            <div className="stepper-label">重量</div>
            <div className="bodyweight-note">体重</div>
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
        <Stepper label="レップ (1刻み)" value={reps} step={1} min={1} unit="回" onChange={setReps} />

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
