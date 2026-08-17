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

  test("excludes bodyweight exercises pending the FUJ-663 decision", () => {
    for (const preset of exercisePresets) {
      expect(preset.equipment).not.toBe("bodyweight");
    }
  });
});
