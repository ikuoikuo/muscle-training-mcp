import { useRef } from "react";
import { snapToStep } from "../weightStep";

type Props = {
  label: string;
  value: number;
  step: number;
  min?: number;
  unit: string;
  format?: (value: number) => string;
  onChange: (value: number) => void;
};

export function Stepper({ label, value, step, min = 0, unit, format, onChange }: Props) {
  const holdRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function clamp(next: number): number {
    return snapToStep(next, step, min);
  }

  function bump(direction: 1 | -1) {
    onChange(clamp(value + direction * step));
  }

  function startHold(direction: 1 | -1) {
    bump(direction);
    holdRef.current = setInterval(() => bump(direction), 150);
  }

  function stopHold() {
    if (holdRef.current) {
      clearInterval(holdRef.current);
      holdRef.current = null;
    }
  }

  const display = format ? format(value) : String(value);
  const atMin = value <= min;

  return (
    <div className="stepper-row">
      <div className="stepper-label">{label}</div>
      <div className="stepper">
        <button
          type="button"
          disabled={atMin}
          onPointerDown={() => startHold(-1)}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          aria-label={`${label} を減らす`}
        >
          −
        </button>
        <div className="val">
          {display}
          <span className="unit">{unit}</span>
        </div>
        <button
          type="button"
          onPointerDown={() => startHold(1)}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          aria-label={`${label} を増やす`}
        >
          +
        </button>
      </div>
    </div>
  );
}
