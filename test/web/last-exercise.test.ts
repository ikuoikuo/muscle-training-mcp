import { describe, expect, it } from "vitest";
import { loadLastExercise, saveLastExercise } from "../../web/src/lastExercise";
import type { Exercise } from "../../web/src/types";

function store(seed: Record<string, string> = {}) {
  return {
    getItem: (k: string) => seed[k] ?? null,
    setItem: (k: string, v: string) => {
      seed[k] = v;
    },
  };
}

const bench: Exercise = {
  id: 1,
  name: "ベンチプレス",
  aliases: [],
  bodyPart: "chest",
  equipment: "barbell",
  measure: "reps",
  isCustom: false,
};

describe("lastExercise", () => {
  it("restores the exercise that was saved", () => {
    const storage = store();
    saveLastExercise(bench, storage);
    expect(loadLastExercise(storage)).toEqual(bench);
  });

  it("returns null when nothing was saved", () => {
    expect(loadLastExercise(store())).toBeNull();
  });

  it("returns null for junk or an incompatible shape instead of throwing", () => {
    expect(loadLastExercise(store({ "record.lastExercise": "{oops" }))).toBeNull();
    expect(loadLastExercise(store({ "record.lastExercise": '{"id":1,"name":"x"}' }))).toBeNull();
  });

  it("survives a storage that refuses to write (private mode)", () => {
    const storage = {
      ...store(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(() => saveLastExercise(bench, storage)).not.toThrow();
  });
});
