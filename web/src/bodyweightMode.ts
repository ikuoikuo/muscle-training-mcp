// 自重種目の重量欄は「体重／補助／加重」の3択（FUJ-765）。weightKg の負値=補助、null=体重、
// 正値=加重という連続軸（docs/design.md §5.1）と UI の3択を相互変換する。
export type WeightMode = "body" | "assist" | "added";

export const DEFAULT_MODE_KG = 2.5;

export function modeFromWeightKg(weightKg: number | null): { mode: WeightMode; kg: number } {
  if (weightKg === null) return { mode: "body", kg: DEFAULT_MODE_KG };
  if (weightKg < 0) return { mode: "assist", kg: -weightKg };
  return { mode: "added", kg: weightKg };
}

export function weightKgFromMode(mode: WeightMode, kg: number): number | null {
  if (mode === "body") return null;
  return mode === "assist" ? -kg : kg;
}

// 非自重種目でも weight_kg が NULL の記録はありうる（MCP から重量を省いて記録した場合）。
// 編集シートで 0kg として上書きすると「重量なし」が 0kg に化けてしまうので、重量には触れない。
export function keepsWeightUnchanged(equipment: string | null, weightKg: number | null): boolean {
  return equipment !== "bodyweight" && weightKg === null;
}
