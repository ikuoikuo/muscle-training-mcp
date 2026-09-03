import { describe, expect, it } from "vitest";
import {
  formatDateJst,
  formatDuration,
  formatSetValue,
  formatWeight,
  minutesToDurationSec,
  secondsToMinutes,
} from "../../web/src/format";

describe("formatWeight", () => {
  it("shows a negative weight as assist weight (アシストマシンの補助重量)", () => {
    expect(formatWeight(-20)).toBe("補助20kg");
  });

  it("keeps null as bodyweight and positive as added weight", () => {
    expect(formatWeight(null)).toBe("体重");
    expect(formatWeight(20)).toBe("20kg");
  });
});

describe("formatDuration", () => {
  it("handles the second/minute boundaries", () => {
    expect(formatDuration(0)).toBe("0秒");
    expect(formatDuration(59)).toBe("59秒");
    expect(formatDuration(60)).toBe("1分");
    expect(formatDuration(90)).toBe("1分30秒");
    expect(formatDuration(1800)).toBe("30分");
  });
});

describe("formatSetValue", () => {
  it("shows duration exercises by their duration, without a rep count", () => {
    expect(formatSetValue(null, 1, 90)).toBe("1分30秒");
  });

  it("shows reps exercises as weight × reps", () => {
    expect(formatSetValue(20, 8, null)).toBe("20kg × 8回");
    expect(formatSetValue(-20, 8, null)).toBe("補助20kg × 8回");
  });
});

describe("secondsToMinutes", () => {
  it("rounds to the nearest minute, minimum 1", () => {
    expect(secondsToMinutes(90)).toBe(2);
    expect(secondsToMinutes(30)).toBe(1);
  });
});

describe("minutesToDurationSec", () => {
  it("converts the minute stepper value to seconds for the API", () => {
    expect(minutesToDurationSec(3)).toBe(180);
  });
});

describe("formatDateJst", () => {
  it("shows the weekday of the JST calendar day itself, not of the UTC instant behind it", () => {
    // 2026-09-03 は木曜、2026-09-05 は土曜。JST 深夜としてパースすると UTC では前日になり、
    // 曜日が1日ずれる（水・金と出る）。
    expect(formatDateJst("2026-09-03")).toBe("9/3(木)");
    expect(formatDateJst("2026-09-05")).toBe("9/5(土)");
  });
});
