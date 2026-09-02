import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users, workoutSets } from "../../src/db/schema";
import { logSets, getExerciseHistory, updateSet } from "../../src/domain/workouts";
import { resolveExercise } from "../../src/domain/exercises";
import { logSetsBodySchema } from "../../src/schemas";
import { eq } from "drizzle-orm";
import type { Db } from "../../src/db/client";

// 補助重量（負値の weight_kg）と時間計測種目 — docs/design.md §5.1 / §5.2 (FUJ-764).
describe("assist weight and timed exercises", () => {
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
        name: "テストアシストチンニング",
        aliases: ["テストアシスト懸垂", "assisted chin-up"],
        bodyPart: "back",
        equipment: "bodyweight",
      },
      {
        userId: null,
        name: "テストベンチプレス",
        aliases: ["テストベンチ", "TBP"],
        bodyPart: "chest",
        equipment: "barbell",
      },
      {
        userId: null,
        name: "テストプランク",
        aliases: ["テストplank", "テストフロントプランク"],
        bodyPart: "core",
        equipment: "bodyweight",
        measure: "duration",
      },
    ]);
  });

  test("keeps the self-best separate per assist level", async () => {
    const assist20 = await logSets(db, {
      userId,
      exercise: "テストアシスト懸垂",
      weightKg: -20,
      reps: 10,
      now: new Date("2026-08-10T03:00:00Z"),
    });
    expect(assist20).toMatchObject({
      status: "logged",
      best: { measure: "reps", value: 10, isNewBest: true },
    });

    // Less assistance is a different population: 10 reps at -20 must not make 6 reps at -10 a
    // non-best, and neither must count as the bodyweight (NULL) best.
    const assist10 = await logSets(db, {
      userId,
      exercise: "テストアシスト懸垂",
      weightKg: -10,
      reps: 6,
      now: new Date("2026-08-12T03:00:00Z"),
    });
    expect(assist10).toMatchObject({ best: { value: 6, isNewBest: true } });

    const bodyweight = await logSets(db, {
      userId,
      exercise: "テストアシスト懸垂",
      weightKg: null,
      reps: 3,
      now: new Date("2026-08-14T03:00:00Z"),
    });
    expect(bodyweight).toMatchObject({ best: { value: 3, isNewBest: true } });
  });

  test("filters history to a single assist level with a negative weight_kg", async () => {
    for (const [weightKg, reps] of [
      [-20, 10],
      [-10, 6],
      [null, 3],
    ] as const) {
      await logSets(db, {
        userId,
        exercise: "テストアシスト懸垂",
        weightKg,
        reps,
        now: new Date("2026-08-17T03:00:00Z"),
      });
    }

    const result = await getExerciseHistory(db, {
      userId,
      exercise: "テストアシスト懸垂",
      weightKg: -20,
    });
    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.entries).toHaveLength(1);
      expect(result.entries[0]).toMatchObject({ weightKg: -20, reps: 10 });
      expect(result.bestAtWeight).toMatchObject({ weightKg: -20, measure: "reps", best: 10 });
    }
  });

  test("rejects a negative weight on a non-bodyweight exercise", async () => {
    const result = await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: -20,
      reps: 5,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    expect(result).toEqual({ status: "weight_not_allowed", exerciseName: "テストベンチプレス" });
    expect(await db.select().from(workoutSets).where(eq(workoutSets.userId, userId))).toHaveLength(0);
  });

  test("logs a timed exercise in seconds with reps fixed at 1 and reports its best", async () => {
    const first = await logSets(db, {
      userId,
      exercise: "テストプランク",
      weightKg: null,
      durationSec: [60, 45],
      now: new Date("2026-08-17T03:00:00Z"),
    });
    expect(first).toMatchObject({
      status: "logged",
      setsInserted: 2,
      best: { measure: "duration", value: 60, isNewBest: true },
    });

    const rows = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(rows.map((r) => [r.reps, r.durationSec])).toEqual([
      [1, 60],
      [1, 45],
    ]);

    const notBetter = await logSets(db, {
      userId,
      exercise: "テストプランク",
      weightKg: null,
      durationSec: 50,
      now: new Date("2026-08-18T03:00:00Z"),
    });
    expect(notBetter).toMatchObject({ best: { value: 60, isNewBest: false } });

    const history = await getExerciseHistory(db, { userId, exercise: "テストプランク" });
    if (history.status === "resolved") {
      expect(history.bestAtWeight).toMatchObject({ measure: "duration", best: 60 });
      expect(history.entries[0].durationSec).toBe(50);
    }
  });

  test("reps and duration_sec are mutually exclusive, and must match the exercise's measure", async () => {
    const base = { exercise: "テストプランク", sets: 1, weightKg: null };
    expect(logSetsBodySchema.safeParse({ ...base, reps: 10, durationSec: 60 }).success).toBe(false);
    expect(logSetsBodySchema.safeParse(base).success).toBe(false);

    expect(
      await logSets(db, { userId, exercise: "テストプランク", weightKg: null, reps: 10 }),
    ).toEqual({ status: "measure_mismatch", exerciseName: "テストプランク", measure: "duration" });

    expect(
      await logSets(db, { userId, exercise: "テストベンチ", weightKg: 60, durationSec: 60 }),
    ).toEqual({ status: "measure_mismatch", exerciseName: "テストベンチプレス", measure: "reps" });
  });

  test("update_set keeps the same measure and assist-weight rules", async () => {
    await logSets(db, {
      userId,
      exercise: "テストプランク",
      weightKg: null,
      durationSec: 60,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    const [set] = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));

    expect(await updateSet(db, { userId, setId: set.id, durationSec: 90 })).toMatchObject({
      status: "updated",
      reps: 1,
      durationSec: 90,
    });
    expect(await updateSet(db, { userId, setId: set.id, reps: 12 })).toMatchObject({
      status: "measure_mismatch",
    });
  });

  test("resolves the new timed presets, which are all measured in seconds", async () => {
    for (const query of ["プランク", "サイドプランク", "ランニング", "ウォーキング", "エアロバイク"]) {
      const result = await resolveExercise(db, { userId, query });
      expect(result.status, query).toBe("resolved");
      if (result.status === "resolved") expect(result.exercise.measure).toBe("duration");
    }
  });
});
