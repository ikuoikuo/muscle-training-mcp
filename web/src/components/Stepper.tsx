import { useEffect, useRef } from "react";
import { holdDelayMs } from "../holdRepeat";
import { snapToStep } from "../weightStep";

type Props = {
  label: string;
  value: number;
  step: number;
  min?: number;
  unit: string;
  onChange: (value: number) => void;
};

export function Stepper({ label, value, step, min = 0, unit, onChange }: Props) {
  const holdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 連打中は親の再レンダーを待たずに自前で値を進める（setTimeout のクロージャに
  // 古い value が焼き付いて、長押ししても 1 段しか動かないのを防ぐ）
  const valueRef = useRef(value);
  valueRef.current = value;

  function stopHold() {
    if (holdRef.current) {
      clearTimeout(holdRef.current);
      holdRef.current = null;
    }
  }

  useEffect(() => stopHold, []);

  function startHold(direction: 1 | -1) {
    stopHold();
    let tick = 0;

    const bump = () => {
      const next = snapToStep(valueRef.current + direction * step, step, min);
      if (next === valueRef.current) return false; // 下限に張り付いたら連打を止める
      valueRef.current = next;
      onChange(next);
      return true;
    };

    const schedule = () => {
      holdRef.current = setTimeout(() => {
        if (!bump()) return stopHold();
        tick += 1;
        schedule();
      }, holdDelayMs(tick));
    };

    if (bump()) schedule();
  }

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
          onPointerCancel={stopHold}
          onPointerLeave={stopHold}
          aria-label={`${label} を ${step}${unit} 減らす`}
        >
          −
        </button>
        <div className="val">
          {value}
          <span className="unit">{unit}</span>
        </div>
        <button
          type="button"
          onPointerDown={() => startHold(1)}
          onPointerUp={stopHold}
          onPointerCancel={stopHold}
          onPointerLeave={stopHold}
          aria-label={`${label} を ${step}${unit} 増やす`}
        >
          +
        </button>
      </div>
    </div>
  );
}
