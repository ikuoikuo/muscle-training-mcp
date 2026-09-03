import { describe, expect, it } from "vitest";
import { snapToStep, weightStepKg, weightStepLabel } from "../../web/src/weightStep";

describe("weightStepKg", () => {
  it("keeps barbells on 2.5kg because plates come in pairs of 1.25kg", () => {
    expect(weightStepKg("barbell")).toBe(2.5);
  });

  it("uses 1kg for dumbbell / machine / cable, which are stocked in 1kg steps", () => {
    expect(weightStepKg("dumbbell")).toBe(1);
    expect(weightStepKg("machine")).toBe(1);
    expect(weightStepKg("cable")).toBe(1);
  });

  it("falls back to 1kg for unknown or missing equipment (MCP allows any string)", () => {
    expect(weightStepKg("チューブ")).toBe(1);
    expect(weightStepKg(null)).toBe(1);
    expect(weightStepKg(undefined)).toBe(1);
  });

  it("shows the step in the label so the user knows what one tap does", () => {
    expect(weightStepLabel("barbell")).toBe("重量 (kg・2.5刻み)");
    expect(weightStepLabel("dumbbell")).toBe("重量 (kg・1刻み)");
  });
});

describe("snapToStep", () => {
  it("pulls an off-grid barbell weight onto the 2.5kg grid so 50kg is reachable (FUJ-773)", () => {
    expect(snapToStep(51, 2.5)).toBe(50);
    expect(snapToStep(53.5, 2.5)).toBe(52.5);
    expect(snapToStep(48.5, 2.5)).toBe(47.5);
  });

  it("leaves values already on the grid alone", () => {
    expect(snapToStep(50, 2.5)).toBe(50);
    expect(snapToStep(47.5, 2.5)).toBe(47.5);
    expect(snapToStep(20, 2.5)).toBe(20);
  });

  it("keeps 1kg-step dumbbells on whole kg, so 51kg stays 51kg", () => {
    expect(snapToStep(51, 1)).toBe(51);
    expect(snapToStep(8, 1, 1)).toBe(8);
  });

  it("never returns below min, even when the grid rounds down past it", () => {
    expect(snapToStep(-5, 2.5)).toBe(0);
    expect(snapToStep(3, 2.5, 2.5)).toBe(2.5);
    expect(snapToStep(0, 1, 1)).toBe(1);
  });
});
