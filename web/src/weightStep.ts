// 重量ステッパーの +/− 刻み。プレートもダンベルも 1.25kg ペア = 2.5kg 単位で組むので、
// 器具を問わず 2.5kg 刻みに統一した（FUJ-773。FUJ-763 のダンベル/マシン 1kg 刻みを差し戻し。
// 1kg 刻みだと長押しで 51kg のような中途半端な値に着地してしまう）。
// 通うジムの器具構成に合わせるときはこの定数だけ直せばよい。
export const WEIGHT_STEP_KG = 2.5;

export const WEIGHT_STEP_LABEL = `重量 (kg・${WEIGHT_STEP_KG}刻み)`;

// 刻み外の値（1kg 刻み時代の記録や、MCP から任意の重量で入った記録）をステッパーの格子に戻す。
// min は格子より優先する: 下に丸めた結果が下限を割ることがある。
export function snapToStep(value: number, step: number, min = 0): number {
  const snapped = Math.round(Math.max(min, value) / step) * step;
  return Math.round(Math.max(min, snapped) * 100) / 100;
}
