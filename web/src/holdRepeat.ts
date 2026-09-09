// 重量・レップの長押し連打間隔。早送りボタンのように、押し続けるほど速く伸びる (FUJ-801)。
// tick は押した瞬間の 1 発目を撃ったあとの連打回数（0 = これから 1 発目を待つ状態）。
const START_DELAY = 400; // 誤タップで走り出さないよう 1 発目までは間を置く
const BASE_DELAY = 200;
const MIN_DELAY = 40; // 25回/秒。1kg 刻みでも指を離す判断が間に合う上限
const ACCEL = 20; // 1連打ごとに詰める ms。押しっぱなし約1.3秒で最速に届く

export function holdDelayMs(tick: number): number {
  if (tick <= 0) return START_DELAY;
  return Math.max(MIN_DELAY, BASE_DELAY - tick * ACCEL);
}
