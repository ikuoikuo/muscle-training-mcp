import type { Exercise } from "./types";

const KEY = "record.lastExercise";

// DOM lib のない tsconfig（test）からも型が付くよう、sessionStorage の使う分だけを型にする。
type Store = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

// 記録画面はタブを移動するとアンマウントされ、選択中の種目が「種目を選択」に戻ってしまう
// （FUJ-798）。sessionStorage に逃がしておいて戻ったときに復元する。タブを閉じたら消える
// 寿命が「移動する直前の種目」の意味に一番近いので localStorage は使わない。
export function saveLastExercise(exercise: Exercise, storage: Store): void {
  try {
    storage.setItem(KEY, JSON.stringify(exercise));
  } catch {
    // プライベートモードや容量超過。復元できないだけなので黙って諦める。
  }
}

export function loadLastExercise(storage: Store): Exercise | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Exercise;
    // 壊れた値や古い形式で記録フォームが落ちないよう、記録に必要な分だけ確認する。
    if (typeof saved?.id !== "number" || typeof saved?.name !== "string") return null;
    if (saved.measure !== "reps" && saved.measure !== "duration") return null;
    return saved;
  } catch {
    return null;
  }
}
