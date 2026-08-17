import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users } from "../../src/db/schema";
import { resolveExercise } from "../../src/domain/exercises";
import type { Db } from "../../src/db/client";

// Fixture names below are deliberately made up (テスト〜) so they never
// collide with the real exercise presets seeded by the migrations that run
// before every test file — see test/acceptance.test.ts for resolution
// against the real seed data.
describe("resolveExercise", () => {
  let db: Db;
  let userId: number;

  beforeEach(async () => {
    db = testDb();
    const [user] = await db
      .insert(users)
      .values({ email: `user-${Math.random()}@example.com` })
      .returning();
    userId = user.id;
    await db.insert(exercises).values({
      userId: null,
      name: "テストベンチプレス",
      aliases: ["テストベンチ", "TBP", "test bench press"],
      bodyPart: "chest",
    });
  });

  test("resolves an alias to its canonical exercise", async () => {
    const result = await resolveExercise(db, {
      userId,
      query: "テストベンチ",
    });
    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.exercise.name).toBe("テストベンチプレス");
    }
  });

  test("returns not_found when nothing matches", async () => {
    const result = await resolveExercise(db, {
      userId,
      query: "存在しない架空種目テスト",
    });
    expect(result.status).toBe("not_found");
  });

  test("returns candidates without resolving when multiple exercises match ambiguously", async () => {
    // Neither name is an exact/alias/prefix match for "テストスクワット", so
    // both are only reachable via the tier-5 substring fallback — a genuine
    // tie.
    await db.insert(exercises).values([
      {
        userId: null,
        name: "ミッドテストスクワット",
        aliases: [],
        bodyPart: "leg",
      },
      {
        userId: null,
        name: "ハーフテストスクワット",
        aliases: [],
        bodyPart: "leg",
      },
    ]);

    const result = await resolveExercise(db, {
      userId,
      query: "テストスクワット",
    });

    expect(result.status).toBe("ambiguous");
    if (result.status === "ambiguous") {
      expect(result.candidates.map((c) => c.name).sort()).toEqual(
        ["ハーフテストスクワット", "ミッドテストスクワット"].sort(),
      );
    }
  });
});
