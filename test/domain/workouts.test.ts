import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users, workoutSets } from "../../src/db/schema";
import { logSets } from "../../src/domain/workouts";
import { eq } from "drizzle-orm";
import type { Db } from "../../src/db/client";

// Fixture names below are deliberately made up (テスト〜) so they never
// collide with the real exercise presets seeded by the migrations that run
// before every test file — see test/acceptance.test.ts for the "ベンチ"
// resolution scenario against the real seed data.
describe("logSets", () => {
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

  test("resolves the alias and inserts a single row for a scalar reps value", async () => {
    const result = await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 1,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    expect(result.status).toBe("logged");
    if (result.status === "logged") {
      expect(result.exerciseName).toBe("テストベンチプレス");
      expect(result.setsInserted).toBe(1);
    }

    const rows = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, userId));
    expect(rows).toHaveLength(1);
    expect(rows[0].weightKg).toBe(100);
    expect(rows[0].reps).toBe(1);
    expect(rows[0].setIndex).toBe(1);
  });

  test("expands an array of reps into one row per set with incrementing set_index", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 80,
      reps: [5, 4, 3],
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const rows = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, userId))
      .orderBy(workoutSets.setIndex);

    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.setIndex)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.reps)).toEqual([5, 4, 3]);
  });

  test("expands the sets shorthand into that many identical-reps rows", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 60,
      reps: 8,
      sets: 3,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const rows = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, userId))
      .orderBy(workoutSets.setIndex);

    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.setIndex)).toEqual([1, 2, 3]);
    expect(rows.every((r) => r.reps === 8)).toBe(true);
  });

  test("does not insert anything when the exercise name is ambiguous", async () => {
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

    const result = await logSets(db, {
      userId,
      exercise: "テストスクワット",
      weightKg: 100,
      reps: 1,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    expect(result.status).toBe("ambiguous");
    const rows = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, userId));
    expect(rows).toHaveLength(0);
  });

  test("stores performed_on using the JST calendar day even when UTC has not rolled over yet", async () => {
    // 2026-08-17T15:30:00Z = 2026-08-18T00:30:00+09:00
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 1,
      now: new Date("2026-08-17T15:30:00Z"),
    });

    const rows = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, userId));
    expect(rows[0].performedOn).toBe("2026-08-18");
  });
});
