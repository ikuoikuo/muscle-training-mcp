/** この距離まで引っ張ってから離すと再読み込みする */
export const PULL_THRESHOLD = 64;
const MAX_PULL = 96;
const RESISTANCE = 0.5;

/** 指の移動量を引っ張り距離に変換する（上方向は 0、下方向は抵抗をかけて上限で止める） */
export function pullDistance(dy: number): number {
  if (dy <= 0) return 0;
  return Math.min(dy * RESISTANCE, MAX_PULL);
}
