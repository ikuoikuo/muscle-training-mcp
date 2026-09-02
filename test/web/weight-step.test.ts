import { describe, expect, it } from "vitest";
import { weightStepKg, weightStepLabel } from "../../web/src/weightStep";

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
