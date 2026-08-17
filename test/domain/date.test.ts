import { describe, expect, test } from "vitest";
import { todayInJst } from "../../src/domain/date";

describe("todayInJst", () => {
  test("returns the JST calendar date for a UTC instant still on the same JST day", () => {
    // 2026-08-17T10:00:00Z = 2026-08-17T19:00:00+09:00
    expect(todayInJst(new Date("2026-08-17T10:00:00Z"))).toBe("2026-08-17");
  });

  test("returns the next JST calendar date when UTC midnight has already crossed into the next JST day", () => {
    // 2026-08-17T15:30:00Z = 2026-08-18T00:30:00+09:00 (JST day already rolled over)
    expect(todayInJst(new Date("2026-08-17T15:30:00Z"))).toBe("2026-08-18");
  });

  test("stays on the previous JST calendar date just before the JST rollover", () => {
    // 2026-08-17T14:59:00Z = 2026-08-17T23:59:00+09:00
    expect(todayInJst(new Date("2026-08-17T14:59:00Z"))).toBe("2026-08-17");
  });
});
