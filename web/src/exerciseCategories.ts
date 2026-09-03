import type { Exercise } from "./types";

export const BODY_PARTS = [
  { value: "chest", label: "胸" },
  { value: "back", label: "背中" },
  { value: "shoulder", label: "肩" },
  { value: "arm", label: "腕" },
  { value: "leg", label: "脚" },
  { value: "core", label: "腹部" },
  { value: "cardio", label: "有酸素" },
];

export const EQUIPMENT = [
  { value: "barbell", label: "バーベル" },
  { value: "dumbbell", label: "ダンベル" },
  { value: "machine", label: "マシン" },
  { value: "cable", label: "ケーブル" },
  { value: "bodyweight", label: "自重" },
];

export type ExerciseCategory = { value: string; label: string; items: Exercise[] };

// body_part は MCP の create_user_exercise では自由文字列（src/mcp/tools.ts）なので、
// BODY_PARTS に無い値の種目も「その他」に必ず現れるようにする。空のカテゴリは出さない。
export function groupByBodyPart(exercises: Exercise[]): ExerciseCategory[] {
  const known = new Set(BODY_PARTS.map((b) => b.value));
  return [
    ...BODY_PARTS.map((b) => ({ ...b, items: exercises.filter((e) => e.bodyPart === b.value) })),
    {
      value: "other",
      label: "その他",
      items: exercises.filter((e) => !known.has(e.bodyPart)),
    },
  ].filter((c) => c.items.length > 0);
}
