export function formatWeight(weightKg: number | null): string {
  return weightKg === null ? "体重" : `${weightKg}kg`;
}

export function formatDateJst(isoDate: string): string {
  const [, month, day] = isoDate.split("-");
  const d = new Date(`${isoDate}T00:00:00+09:00`);
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][d.getUTCDay()];
  return `${Number(month)}/${Number(day)}(${weekday})`;
}

export function todayJst(): string {
  const now = new Date();
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 10);
}
