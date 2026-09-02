import { Stepper } from "./Stepper";
import type { WeightMode } from "../bodyweightMode";

type Props = {
  mode: WeightMode;
  onModeChange: (mode: WeightMode) => void;
  kg: number;
  onKgChange: (kg: number) => void;
};

const OPTIONS: { value: WeightMode; label: string }[] = [
  { value: "body", label: "体重" },
  { value: "assist", label: "補助" },
  { value: "added", label: "加重" },
];

export function WeightModeSegment({ mode, onModeChange, kg, onKgChange }: Props) {
  return (
    <div className="stepper-row">
      <div className="stepper-label">重量</div>
      <div className="segment">
        {OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={mode === opt.value ? "active" : ""}
            onClick={() => onModeChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {mode !== "body" && (
        <Stepper
          label={`${mode === "assist" ? "補助" : "加重"} (kg・2.5刻み)`}
          value={kg}
          step={2.5}
          min={2.5}
          unit="kg"
          onChange={onKgChange}
        />
      )}
    </div>
  );
}
