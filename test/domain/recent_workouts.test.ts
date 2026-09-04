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

  test("groups sets from within the default 30-day window by day and excludes older sessions", async () => {
    // Within the default 30-day window (anchored at 2026-08-17 JST, so it reaches back to 2026-07-19).
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      sets: 2,
      now: new Date("2026-08-15T03:00:00Z"),
    });
    // The oldest day still inside the window.
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 95,
      reps: 5,
      now: new Date("2026-07-19T03:00:00Z"),
    });
    // One day too old.
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 90,
      reps: 5,
      now: new Date("2026-07-18T03:00:00Z"),
    });

    const days = await getRecentWorkouts(db, {
      userId,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    expect(days.map((d) => d.performedOn)).toEqual(["2026-08-15", "2026-07-19"]);
    expect(days[0].entries).toHaveLength(2);
  });
});
