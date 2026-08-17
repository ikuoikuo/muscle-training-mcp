import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users } from "../../src/db/schema";
import { logSets, getRecentWorkouts } from "../../src/domain/workouts";
import type { Db } from "../../src/db/client";

// Fixture name below is deliberately made up (テスト〜) so it never collides
// with the real exercise presets seeded by the migrations that run before
// every test file.
describe("getRecentWorkouts", () => {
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

  test("groups sets from within the window by day and excludes older sessions", async () => {
    // Within the default 7-day window (anchored at 2026-08-17 JST).
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      sets: 2,
      now: new Date("2026-08-15T03:00:00Z"),
    });
    // Outside the window.
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 90,
      reps: 5,
      now: new Date("2026-08-01T03:00:00Z"),
    });

    const days = await getRecentWorkouts(db, {
      userId,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    expect(days).toHaveLength(1);
    expect(days[0].performedOn).toBe("2026-08-15");
    expect(days[0].entries).toHaveLength(2);
  });
});
