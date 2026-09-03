import { describe, expect, it } from "vitest";
import { keepsWeightUnchanged, modeFromWeightKg, weightKgFromMode } from "../../web/src/bodyweightMode";

describe("weightKgFromMode", () => {
  it("sends null for 体重, a negative value for 補助, a positive value for 加重", () => {
    expect(weightKgFromMode("body", 20)).toBeNull();
    expect(weightKgFromMode("assist", 20)).toBe(-20);
    expect(weightKgFromMode("added", 20)).toBe(20);
  });
});

describe("modeFromWeightKg", () => {
  it("maps null to 体重, negative to 補助 (absolute value), positive to 加重", () => {
    expect(modeFromWeightKg(null).mode).toBe("body");
    expect(modeFromWeightKg(-20)).toEqual({ mode: "assist", kg: 20 });
    expect(modeFromWeightKg(20)).toEqual({ mode: "added", kg: 20 });
  });
});

describe("keepsWeightUnchanged", () => {
  it("leaves the weight alone for a non-bodyweight set logged without a weight", () => {
    expect(keepsWeightUnchanged("machine", null)).toBe(true);
  });

  it("edits the weight normally otherwise", () => {
    expect(keepsWeightUnchanged("machine", 40)).toBe(false);
    expect(keepsWeightUnchanged("bodyweight", null)).toBe(false);
  });
});
