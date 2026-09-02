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

  test("omitting weight_kg records a bodyweight set as weight_kg IS NULL, not 0", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テスト懸垂",
      aliases: ["テストプルアップ"],
      bodyPart: "back",
      equipment: "bodyweight",
    });

    const result = await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: null,
      reps: 10,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    expect(result.status).toBe("logged");
    if (result.status === "logged") {
      expect(result.best).toEqual({ measure: "reps", value: 10, isNewBest: true });
    }

    const rows = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, userId));
    expect(rows).toHaveLength(1);
    expect(rows[0].weightKg).toBeNull();
    expect(rows[0].reps).toBe(10);
  });

  test("tracks bestReps across bodyweight sessions without conflating them with 0kg sets", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テスト懸垂",
      aliases: ["テストプルアップ"],
      bodyPart: "back",
      equipment: "bodyweight",
    });

    await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: null,
      reps: 8,
      now: new Date("2026-08-10T03:00:00Z"),
    });
    // A 0kg (empty bar) set for the same exercise must not be treated as the same
    // population as the bodyweight (NULL) sets — see docs/design.md §5.1.
    const zeroKgResult = await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: 0,
      reps: 20,
      now: new Date("2026-08-12T03:00:00Z"),
    });
    expect(zeroKgResult.status).toBe("logged");
    if (zeroKgResult.status === "logged") {
      expect(zeroKgResult.best).toEqual({ measure: "reps", value: 20, isNewBest: true });
    }

    const bodyweightResult = await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: null,
      reps: 12,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    expect(bodyweightResult.status).toBe("logged");
    if (bodyweightResult.status === "logged") {
      expect(bodyweightResult.best).toEqual({ measure: "reps", value: 12, isNewBest: true });
    }

    const rows = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, userId));
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.weightKg === null)).toHaveLength(2);
  });
});

// FUJ-764: assist weight (negative weight_kg) and duration-measured exercises.
describe("logSets - assist weight and duration measure (FUJ-764)", () => {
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
      name: "テスト懸垂",
      aliases: ["テストプルアップ"],
      bodyPart: "back",
      equipment: "bodyweight",
    });
    await db.insert(exercises).values({
      userId: null,
      name: "テストベンチプレス",
      aliases: ["テストベンチ"],
      bodyPart: "chest",
      equipment: "barbell",
    });
    await db.insert(exercises).values({
      userId: null,
      name: "テストプランク",
      aliases: ["test plank"],
      bodyPart: "core",
      equipment: "bodyweight",
      measure: "duration",
    });
  });

  test("rejects a negative weight_kg on a non-bodyweight exercise", async () => {
    const result = await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: -20,
      reps: 5,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    expect(result.status).toBe("weight_not_allowed");

    const rows = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(rows).toHaveLength(0);
  });

  test("allows a negative weight_kg (assist weight) on a bodyweight exercise", async () => {
    const result = await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: -20,
      reps: 5,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    expect(result.status).toBe("logged");

    const rows = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(rows[0].weightKg).toBe(-20);
  });

  test("tracks self-best separately per assist level, not conflated across levels", async () => {
    await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: -20,
      reps: 5,
      now: new Date("2026-08-10T03:00:00Z"),
    });
    await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: -10,
      reps: 8,
      now: new Date("2026-08-12T03:00:00Z"),
    });
    const secondAt20 = await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: -20,
      reps: 3,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    expect(secondAt20.status).toBe("logged");
    if (secondAt20.status === "logged") {
      // -10 (a lighter assist / harder set) has a best of 8, but that must not
      // leak into the -20 assist level's own self-best, which stays at 5.
      expect(secondAt20.best).toEqual({ measure: "reps", value: 5, isNewBest: false });
    }
  });

  test("measure_mismatch when reps is given for a duration-measured exercise", async () => {
    const result = await logSets(db, {
      userId,
      exercise: "テストプランク",
      weightKg: null,
      reps: 10,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    expect(result.status).toBe("measure_mismatch");
    if (result.status === "measure_mismatch") {
      expect(result.measure).toBe("duration");
    }
  });

  test("measure_mismatch when duration_sec is given for a reps-measured exercise", async () => {
    const result = await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: null,
      durationSec: 30,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    expect(result.status).toBe("measure_mismatch");
    if (result.status === "measure_mismatch") {
      expect(result.measure).toBe("reps");
    }
  });

  test("logs a duration-measured set with reps fixed at 1 and tracks best duration", async () => {
    const result = await logSets(db, {
      userId,
      exercise: "テストプランク",
      weightKg: null,
      durationSec: 60,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    expect(result.status).toBe("logged");
    if (result.status === "logged") {
      expect(result.best).toEqual({ measure: "duration", value: 60, isNewBest: true });
    }

    const rows = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(rows).toHaveLength(1);
    expect(rows[0].reps).toBe(1);
    expect(rows[0].durationSec).toBe(60);

    const better = await logSets(db, {
      userId,
      exercise: "テストプランク",
      weightKg: null,
      durationSec: 45,
      now: new Date("2026-08-18T03:00:00Z"),
    });
    expect(better.status).toBe("logged");
    if (better.status === "logged") {
      expect(better.best).toEqual({ measure: "duration", value: 60, isNewBest: false });
    }
  });

  test("expands a scalar duration_sec with the sets shorthand into that many rows", async () => {
    await logSets(db, {
      userId,
      exercise: "テストプランク",
      weightKg: null,
      durationSec: 30,
      sets: 3,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const rows = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, userId))
      .orderBy(workoutSets.setIndex);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.durationSec === 30 && r.reps === 1)).toBe(true);
    expect(rows.map((r) => r.setIndex)).toEqual([1, 2, 3]);
  });
});
