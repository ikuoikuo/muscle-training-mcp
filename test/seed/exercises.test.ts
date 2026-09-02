import { describe, test, expect } from "vitest";
import { exercisePresets } from "../../src/seed/exercises";

// 時間計測種目 (measure: "duration") added in FUJ-764 — docs/design.md §5.2.
const TIMED_PRESETS = ["プランク", "サイドプランク", "ランニング", "ウォーキング", "エアロバイク"];

describe("exercisePresets", () => {
  test("has between 40 and 60 presets", () => {
    expect(exercisePresets.length).toBeGreaterThanOrEqual(40);
    expect(exercisePresets.length).toBeLessThanOrEqual(60);
  });

  test("every preset has at least two aliases", () => {
    for (const preset of exercisePresets) {
      expect(preset.aliases.length).toBeGreaterThanOrEqual(2);
    }
  });

  test("preset names are unique", () => {
    const names = exercisePresets.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test("covers every major body part", () => {
    const bodyParts = new Set(exercisePresets.map((p) => p.bodyPart));
    expect(bodyParts).toEqual(
      new Set(["chest", "back", "shoulder", "arm", "leg", "core", "cardio"]),
    );
  });

  test("timed presets are the only ones with measure: duration (FUJ-764)", () => {
    const timed = exercisePresets.filter((p) => p.measure === "duration");
    expect(new Set(timed.map((p) => p.name))).toEqual(new Set(TIMED_PRESETS));
  });

  test("restores the exact 9 bodyweight presets removed in d8bdb36 (FUJ-664, 2026-08-18確定)", () => {
    // measure: "duration" presets (プランク等) came later in FUJ-764 and are checked above.
    const bodyweight = exercisePresets.filter(
      (p) => p.equipment === "bodyweight" && p.measure !== "duration",
    );
    const names = bodyweight.map((p) => p.name);
    expect(new Set(names)).toEqual(
      new Set([
        "ディップス",
        "プッシュアップ",
        "チンニング",
        "クランチ",
        "シットアップ",
        "レッグレイズ",
        "ハンギングレッグレイズ",
        "アブローラー",
        "ロシアンツイスト",
      ]),
    );
    for (const preset of bodyweight) {
      expect(preset.aliases.length).toBeGreaterThanOrEqual(2);
    }
  });

  test("チンニング carries 懸垂 as an alias rather than as its own preset (d8bdb36の元定義通り)", () => {
    const chinning = exercisePresets.find((p) => p.name === "チンニング");
    expect(chinning).toBeDefined();
    expect(chinning!.aliases).toContain("懸垂");
    expect(exercisePresets.some((p) => p.name === "懸垂")).toBe(false);
  });

  test("cardio presets are all timed", () => {
    for (const preset of exercisePresets.filter((p) => p.bodyPart === "cardio")) {
      expect(preset.measure).toBe("duration");
    }
  });
});
