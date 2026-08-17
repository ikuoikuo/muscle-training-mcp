import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users } from "../../src/db/schema";
import { listExercises } from "../../src/domain/exercises";
import { exercisePresets } from "../../src/seed/exercises";
import type { Db } from "../../src/db/client";

// Fixture names below are deliberately made up (テスト〜) so they never
// collide with the real exercise presets seeded by the migrations that run
// before every test file.
describe("listExercises", () => {
  let db: Db;
  let userId: number;

  beforeEach(async () => {
    db = testDb();
    const [user] = await db
      .insert(users)
      .values({ email: `user-${Math.random()}@example.com` })
      .returning();
    userId = user.id;
    await db.insert(exercises).values([
      {
        userId: null,
        name: "テストベンチプレス",
        aliases: ["テストベンチ", "TBP"],
        bodyPart: "chest",
      },
      {
        userId: null,
        name: "テストスクワット",
        aliases: ["TSQ"],
        bodyPart: "leg",
      },
    ]);
  });

  test("returns every visible exercise, including presets, when no query is given", async () => {
    const result = await listExercises(db, { userId });
    expect(result).toHaveLength(exercisePresets.length + 2);
    expect(result.map((e) => e.name)).toEqual(
      expect.arrayContaining(["テストベンチプレス", "テストスクワット"]),
    );
  });

  test("filters to exercises whose name or alias partially matches the query", async () => {
    const result = await listExercises(db, { userId, query: "TBP" });
    expect(result.map((e) => e.name)).toEqual(["テストベンチプレス"]);
  });
});
