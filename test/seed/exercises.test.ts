import { describe, test, expect } from "vitest";
import { exercisePresets } from "../../src/seed/exercises";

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

  test("covers every major body part including cardio (FUJ-764)", () => {
    const bodyParts = new Set(exercisePresets.map((p) => p.bodyPart));
    expect(bodyParts).toEqual(
      new Set(["chest", "back", "shoulder", "arm", "leg", "core", "cardio"]),
    );
  });

  test("restores the exact 9 bodyweight presets removed in d8bdb36 (FUJ-664, 2026-08-18確定)", () => {
    const bodyweight = exercisePresets.filter(
      (p) => p.equipment === "bodyweight" && (p.measure ?? "reps") === "reps",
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

  test("adds the 5 duration-measured presets in scope for FUJ-764", () => {
    const durationPresets = exercisePresets.filter((p) => p.measure === "duration");
    const names = durationPresets.map((p) => p.name);
    expect(new Set(names)).toEqual(
      new Set(["プランク", "サイドプランク", "ランニング", "ウォーキング", "エアロバイク"]),
    );
    for (const preset of durationPresets) {
      expect(preset.aliases.length).toBeGreaterThanOrEqual(1);
    }
  });

  test("every non-duration preset defaults to measure: reps (implicit, not written)", () => {
    for (const preset of exercisePresets) {
      if (preset.measure === "duration") continue;
      expect(preset.measure).toBeUndefined();
    }
  });
});
