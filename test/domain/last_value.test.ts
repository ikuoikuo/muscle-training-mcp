import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users } from "../../src/db/schema";
import { logSets, getLastValue } from "../../src/domain/workouts";
import type { Db } from "../../src/db/client";

// Fixture name below is deliberately made up (テスト〜) so it never collides
// with the real exercise presets seeded by the migrations that run before
// every test file.
describe("getLastValue", () => {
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
      aliases: ["テストベンチ"],
      bodyPart: "chest",
    });
  });

  test("returns null when the exercise has never been logged", async () => {
    const result = await getLastValue(db, { userId, exercise: "テストベンチ" });
    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.lastValue).toBeNull();
    }
  });

  test("returns the most recently logged weight and reps, not the heaviest", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      now: new Date("2026-08-10T03:00:00Z"),
    });
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 60,
      reps: 8,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const result = await getLastValue(db, { userId, exercise: "テストベンチ" });
    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.lastValue).toEqual({
        weightKg: 60,
        reps: 8,
        durationSec: null,
        performedOn: "2026-08-17",
      });
    }
  });

  test("returns ambiguous when the exercise name is ambiguous", async () => {
    await db.insert(exercises).values([
      { userId: null, name: "ミッドテストスクワット", aliases: [], bodyPart: "leg" },
      { userId: null, name: "ハーフテストスクワット", aliases: [], bodyPart: "leg" },
    ]);

    const result = await getLastValue(db, { userId, exercise: "テストスクワット" });
    expect(result.status).toBe("ambiguous");
  });
});
