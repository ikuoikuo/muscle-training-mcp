import { describe, expect, it } from "vitest";
import { WEIGHT_STEP_KG, WEIGHT_STEP_LABEL, snapToStep } from "../../web/src/weightStep";

describe("WEIGHT_STEP_KG", () => {
  it("uses 2.5kg for every equipment because plates and dumbbells come in 1.25kg pairs (FUJ-773)", () => {
    expect(WEIGHT_STEP_KG).toBe(2.5);
  });

  it("shows the step in the label so the user knows what one tap does", () => {
    expect(WEIGHT_STEP_LABEL).toBe("重量 (kg・2.5刻み)");
  });
});

describe("snapToStep", () => {
  it("pulls the 1kg-era leftovers like 51kg back onto the 2.5kg grid", () => {
    expect(snapToStep(51, 2.5)).toBe(50);
    expect(snapToStep(53.5, 2.5)).toBe(52.5);
    expect(snapToStep(48.5, 2.5)).toBe(47.5);
  });

  it("leaves values already on the grid alone", () => {
    expect(snapToStep(0, 2.5)).toBe(0);
    expect(snapToStep(2.5, 2.5)).toBe(2.5);
    expect(snapToStep(60, 2.5)).toBe(60);
  });

  it("never returns below min, even when the grid rounds down past it", () => {
    expect(snapToStep(-5, 2.5)).toBe(0);
    expect(snapToStep(3, 2.5, 2.5)).toBe(2.5);
    expect(snapToStep(0, 1, 1)).toBe(1);
  });

  it("keeps whole-number steppers (reps, minutes) whole", () => {
    expect(snapToStep(8, 1, 1)).toBe(8);
    expect(snapToStep(9, 1, 1)).toBe(9);
  });
});
