import { describe, expect, it } from "vitest";
import { PULL_THRESHOLD, pullDistance } from "../../web/src/pullToRefresh";

describe("pullDistance", () => {
  it("ignores upward and zero movement so通常のスクロールを邪魔しない", () => {
    expect(pullDistance(-50)).toBe(0);
    expect(pullDistance(0)).toBe(0);
  });

  it("applies resistance so the indicator moves slower than the finger", () => {
    expect(pullDistance(40)).toBe(20);
  });

  it("clamps far pulls instead of letting the indicator run off screen", () => {
    expect(pullDistance(10000)).toBe(96);
    expect(pullDistance(10000)).toBe(pullDistance(1000));
  });

  it("reaches the refresh threshold within a comfortable thumb swipe", () => {
    expect(pullDistance(PULL_THRESHOLD * 2)).toBeGreaterThanOrEqual(PULL_THRESHOLD);
    expect(pullDistance(PULL_THRESHOLD)).toBeLessThan(PULL_THRESHOLD);
  });
});
