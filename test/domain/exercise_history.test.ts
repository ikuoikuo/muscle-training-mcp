import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users } from "../../src/db/schema";
import { logSets, getExerciseHistory } from "../../src/domain/workouts";
import type { Db } from "../../src/db/client";

// Fixture names below are deliberately made up (テスト〜) so they never
// collide with the real exercise presets seeded by the migrations that run
// before every test file.
describe("getExerciseHistory", () => {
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

  test("reports the best reps recorded at a given weight after logging a single set", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 1,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const result = await getExerciseHistory(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
    });

    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.bestAtWeight?.maxReps).toBe(1);
      expect(result.bestAtWeight?.lastPerformedOn).toBe("2026-08-17");
    }
  });

  test("entries include the set id, so a set can be targeted by update_set/delete_set", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 1,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const result = await getExerciseHistory(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
    });

    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.entries).toHaveLength(1);
      expect(typeof result.entries[0].id).toBe("number");
    }
  });

  test("tracks the best reps across multiple sessions at the same weight", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 3,
      now: new Date("2026-08-10T03:00:00Z"),
    });
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const result = await getExerciseHistory(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
    });

    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.bestAtWeight?.maxReps).toBe(5);
    }
  });

  test("returns ambiguous without a history when the exercise name is ambiguous", async () => {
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

    const result = await getExerciseHistory(db, {
      userId,
      exercise: "テストスクワット",
    });

    expect(result.status).toBe("ambiguous");
  });

  test("omitting weight_kg for a bodyweight exercise computes bestAtWeight over the NULL population", async () => {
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
    await logSets(db, {
      userId,
      exercise: "テスト懸垂",
      weightKg: null,
      reps: 10,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const result = await getExerciseHistory(db, {
      userId,
      exercise: "テスト懸垂",
    });

    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.bestAtWeight?.weightKg).toBeNull();
      expect(result.bestAtWeight?.maxReps).toBe(10);
      expect(result.entries).toHaveLength(2);
      expect(result.entries.every((e) => e.weightKg === null)).toBe(true);
    }
  });

  test("omitting weight_kg for a normal weighted exercise does not compute bestAtWeight (unchanged behaviour)", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 1,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const result = await getExerciseHistory(db, {
      userId,
      exercise: "テストベンチ",
    });

    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.bestAtWeight).toBeUndefined();
    }
  });
});
