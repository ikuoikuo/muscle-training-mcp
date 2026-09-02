// 重量ステッパーの +/− 刻み。バーベルは 1.25kg プレート2枚 = 2.5kg 単位でしか変えられないが、
// ダンベル・マシン・ケーブルは 1kg 刻みで置いてあるジムが多いので分けている (FUJ-763)。
// 通うジムの器具構成に合わせるときはこの関数だけ直せばよい。
export function weightStepKg(equipment: string | null | undefined): number {
  return equipment === "barbell" ? 2.5 : 1;
}

export function weightStepLabel(equipment: string | null | undefined): string {
  return `重量 (kg・${weightStepKg(equipment)}刻み)`;
}
