export function formatWeight(weightKg: number | null): string {
  if (weightKg === null) return "体重";
  return weightKg < 0 ? `補助${-weightKg}kg` : `${weightKg}kg`;
}

// チャット（MCP）経由では秒単位の端数も記録されるため、分の入力単位でも表示は秒までカバーする。
export function formatDuration(sec: number): string {
  const minutes = Math.floor(sec / 60);
  const seconds = sec % 60;
  if (minutes === 0) return `${seconds}秒`;
  if (seconds === 0) return `${minutes}分`;
  return `${minutes}分${seconds}秒`;
}

// 分ステッパーの初期値。端数は四捨五入し、0分にはせず最低1分にする。
export function secondsToMinutes(sec: number): number {
  return Math.max(1, Math.round(sec / 60));
}

export function minutesToDurationSec(min: number): number {
  return min * 60;
}

export function formatSetValue(
  weightKg: number | null,
  reps: number,
  durationSec: number | null,
): string {
  if (durationSec !== null) return formatDuration(durationSec);
  return `${formatWeight(weightKg)} × ${reps}回`;
}

export function formatDateJst(isoDate: string): string {
  const [, month, day] = isoDate.split("-");
  // performed_on is already a JST calendar day, so parse it as UTC midnight and read the weekday
  // in UTC. Parsing it as JST midnight (`+09:00`) lands on 15:00 UTC the *previous* day, which
  // made getUTCDay() report the wrong weekday for every date.
  const d = new Date(`${isoDate}T00:00:00Z`);
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][d.getUTCDay()];
  return `${Number(month)}/${Number(day)}(${weekday})`;
}

export function todayJst(): string {
  const now = new Date();
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 10);
}
