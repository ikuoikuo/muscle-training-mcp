// 重量ステッパーの +/− 刻み。バーベルは 1.25kg プレート2枚 = 2.5kg 単位でしか変えられないが、
// ダンベル・マシン・ケーブルは 1kg 刻みで置いてあるジムが多いので分けている (FUJ-763)。
// 通うジムの器具構成に合わせるときはこの関数だけ直せばよい。
export function weightStepKg(equipment: string | null | undefined): number {
  return equipment === "barbell" ? 2.5 : 1;
}

export function weightStepLabel(equipment: string | null | undefined): string {
  return `重量 (kg・${weightStepKg(equipment)}刻み)`;
}

// 刻み外の重量をステッパーの格子に丸める。バーベル種目に 51kg のような値が残っていると
// 2.5kg 刻みでは 53.5 / 48.5 …しか出せず 50kg に到達できないため、前回値プリフィルと
// +/− の両方で格子に乗せ直す (FUJ-773)。min は格子より優先する（下に丸めると下限を割りうる）。
export function snapToStep(value: number, step: number, min = 0): number {
  const snapped = Math.round(Math.max(min, value) / step) * step;
  return Math.round(Math.max(min, snapped) * 100) / 100;
}
