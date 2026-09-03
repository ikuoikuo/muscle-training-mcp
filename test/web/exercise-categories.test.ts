import { describe, expect, it } from "vitest";
import { BODY_PARTS, groupByBodyPart } from "../../web/src/exerciseCategories";
import type { Exercise } from "../../web/src/types";

function ex(id: number, name: string, bodyPart: string): Exercise {
  return { id, name, aliases: [], bodyPart, equipment: "barbell", measure: "reps", isCustom: false };
}

describe("groupByBodyPart", () => {
  it("groups by body part in BODY_PARTS order and hides empty categories", () => {
    const grouped = groupByBodyPart([
      ex(1, "スクワット", "leg"),
      ex(2, "ベンチプレス", "chest"),
      ex(3, "ダンベルフライ", "chest"),
    ]);
    expect(grouped.map((c) => c.value)).toEqual(["chest", "leg"]);
    expect(grouped[0].items.map((e) => e.name)).toEqual(["ベンチプレス", "ダンベルフライ"]);
  });

  it("puts unknown body parts (MCP allows any string) in その他 so they stay reachable", () => {
    const grouped = groupByBodyPart([ex(1, "ふくらはぎ上げ", "calf")]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].value).toBe("other");
    expect(grouped[0].items[0].name).toBe("ふくらはぎ上げ");
  });

  it("covers every preset body part used by the seed data", () => {
    expect(BODY_PARTS.map((b) => b.value)).toEqual([
      "chest",
      "back",
      "shoulder",
      "arm",
      "leg",
      "core",
      "cardio",
    ]);
  });
});
