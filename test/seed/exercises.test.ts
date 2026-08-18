import { describe, test, expect } from "vitest";
import { exercisePresets } from "../../src/seed/exercises";

const FORBIDDEN_KEYWORDS = [
  "プランク",
  "plank",
  "ランニング",
  "running",
  "バイク",
  "エアロビ",
  "ジョギング",
];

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
      new Set(["chest", "back", "shoulder", "arm", "leg", "core"]),
    );
  });

  test("excludes cardio and timed exercises out of v1 scope", () => {
    for (const preset of exercisePresets) {
      const haystack = [preset.name, ...preset.aliases].join(" ").toLowerCase();
      for (const forbidden of FORBIDDEN_KEYWORDS) {
        expect(haystack).not.toContain(forbidden.toLowerCase());
      }
    }
  });

  test("includes bodyweight exercises with pull-up and push-up aliases (FUJ-663, 2026-08-18確定)", () => {
    const bodyweight = exercisePresets.filter((p) => p.equipment === "bodyweight");
    expect(bodyweight.length).toBeGreaterThan(0);
    for (const preset of bodyweight) {
      expect(preset.aliases.length).toBeGreaterThanOrEqual(2);
    }

    const normalizedAliases = bodyweight.flatMap((p) => p.aliases.map((a) => a.toLowerCase()));
    expect(normalizedAliases).toContain("プルアップ");
    expect(normalizedAliases).toContain("pull-up");
    expect(normalizedAliases).toContain("プッシュアップ");
    expect(normalizedAliases).toContain("push-up");
  });

  test("bodyweight presets are not timed/cardio exercises out of v1 scope", () => {
    const bodyweight = exercisePresets.filter((p) => p.equipment === "bodyweight");
    for (const preset of bodyweight) {
      const haystack = [preset.name, ...preset.aliases].join(" ").toLowerCase();
      expect(haystack).not.toContain("プランク");
      expect(haystack).not.toContain("plank");
    }
  });
});
