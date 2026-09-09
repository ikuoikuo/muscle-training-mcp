import { describe, expect, it } from "vitest";
import { holdDelayMs } from "../../web/src/holdRepeat";

describe("holdDelayMs", () => {
  it("waits before the second bump so a tap stays a single step", () => {
    expect(holdDelayMs(0)).toBe(400);
  });

  it("speeds up on every repeat like a fast-forward button (FUJ-801)", () => {
    const delays = [1, 2, 3, 4, 5].map(holdDelayMs);
    expect(delays).toEqual([...delays].sort((a, b) => b - a));
    expect(new Set(delays).size).toBe(delays.length);
  });

  it("stops accelerating at 40ms so the value stays readable", () => {
    expect(holdDelayMs(8)).toBe(40);
    expect(holdDelayMs(1000)).toBe(40);
  });
});
