import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users, workoutSets } from "../../src/db/schema";
import { deleteUserExercise } from "../../src/domain/exercises";
import { logSets } from "../../src/domain/workouts";
import { eq } from "drizzle-orm";
import type { Db } from "../../src/db/client";

// Fixture names below are deliberately made up (テスト〜) so they never
// collide with the real exercise presets seeded by the migrations that run
// before every test file.
describe("deleteUserExercise", () => {
  let db: Db;
  let userId: number;
  let otherUserId: number;

  beforeEach(async () => {
    db = testDb();
    const [user] = await db
      .insert(users)
      .values({ email: `user-${Math.random()}@example.com` })
      .returning();
    userId = user.id;
    const [otherUser] = await db
      .insert(users)
      .values({ email: `other-${Math.random()}@example.com` })
      .returning();
    otherUserId = otherUser.id;
  });

  test("deletes a user-added exercise with no sets", async () => {
    const [created] = await db
      .insert(exercises)
      .values({ userId, name: "テストケーブルフライ", aliases: [], bodyPart: "chest" })
      .returning();

    const result = await deleteUserExercise(db, { userId, exerciseId: created.id });
    expect(result.status).toBe("deleted");
    if (result.status === "deleted") {
      expect(result.deletedSets).toBe(0);
    }

    const remaining = await db.select().from(exercises).where(eq(exercises.id, created.id));
    expect(remaining).toHaveLength(0);
  });

  test("refuses to delete a preset exercise", async () => {
    const [preset] = await db
      .insert(exercises)
      .values({ userId: null, name: "テストプリセット種目", aliases: [], bodyPart: "chest" })
      .returning();

    const result = await deleteUserExercise(db, { userId, exerciseId: preset.id });
    expect(result.status).toBe("preset_not_deletable");

    const remaining = await db.select().from(exercises).where(eq(exercises.id, preset.id));
    expect(remaining).toHaveLength(1);
  });

  test("refuses to delete another user's exercise", async () => {
    const [othersExercise] = await db
      .insert(exercises)
      .values({ userId: otherUserId, name: "テスト他人種目", aliases: [], bodyPart: "chest" })
      .returning();

    const result = await deleteUserExercise(db, { userId, exerciseId: othersExercise.id });
    expect(result.status).toBe("not_found");

    const remaining = await db
      .select()
      .from(exercises)
      .where(eq(exercises.id, othersExercise.id));
    expect(remaining).toHaveLength(1);
  });

  test("refuses to delete an exercise with logged sets by default, reporting the count", async () => {
    const [created] = await db
      .insert(exercises)
      .values({ userId, name: "テストレッグプレス", aliases: [], bodyPart: "leg" })
      .returning();
    await logSets(db, {
      userId,
      exercise: "テストレッグプレス",
      weightKg: 100,
      reps: 5,
      sets: 2,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const result = await deleteUserExercise(db, { userId, exerciseId: created.id });
    expect(result.status).toBe("has_sets");
    if (result.status === "has_sets") {
      expect(result.setsCount).toBe(2);
    }

    const remaining = await db.select().from(exercises).where(eq(exercises.id, created.id));
    expect(remaining).toHaveLength(1);
  });

  test("deletes an exercise and its sets when force:true", async () => {
    const [created] = await db
      .insert(exercises)
      .values({ userId, name: "テストレッグカール", aliases: [], bodyPart: "leg" })
      .returning();
    await logSets(db, {
      userId,
      exercise: "テストレッグカール",
      weightKg: 40,
      reps: 10,
      sets: 3,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const result = await deleteUserExercise(db, { userId, exerciseId: created.id, force: true });
    expect(result.status).toBe("deleted");
    if (result.status === "deleted") {
      expect(result.deletedSets).toBe(3);
    }

    const remainingExercise = await db
      .select()
      .from(exercises)
      .where(eq(exercises.id, created.id));
    expect(remainingExercise).toHaveLength(0);
    const remainingSets = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.exerciseId, created.id));
    expect(remainingSets).toHaveLength(0);
  });

  test("deletes on a fuzzy (substring-only) name match, same as log_sets's resolution", async () => {
    const [created] = await db
      .insert(exercises)
      .values({
        userId,
        name: "テストジグザグプレス",
        aliases: ["テストジグザグ"],
        bodyPart: "chest",
      })
      .returning();

    // "ジグザグ" is only a substring match against "テストジグザグプレス" / "テストジグザグ".
    // Deletion now resolves the exercise the same way log_sets does (FUJ-684; previously this
    // was refused — docs/design.md's revocation note on the change).
    const result = await deleteUserExercise(db, { userId, exercise: "ジグザグ" });
    expect(result.status).toBe("deleted");

    const remaining = await db.select().from(exercises).where(eq(exercises.id, created.id));
    expect(remaining).toHaveLength(0);
  });

  test("does not delete when a fuzzy name match is ambiguous, and returns candidates", async () => {
    await db.insert(exercises).values([
      { userId, name: "テストミッドジグザグA", aliases: [], bodyPart: "chest" },
      { userId, name: "テストミッドジグザグB", aliases: [], bodyPart: "chest" },
    ]);

    const result = await deleteUserExercise(db, { userId, exercise: "ミッドジグザグ" });
    expect(result.status).toBe("ambiguous");
    if (result.status === "ambiguous") {
      expect(result.candidates.map((c) => c.name).sort()).toEqual([
        "テストミッドジグザグA",
        "テストミッドジグザグB",
      ]);
    }

    const remaining = await db
      .select()
      .from(exercises)
      .where(eq(exercises.name, "テストミッドジグザグA"));
    expect(remaining).toHaveLength(1);
  });

  test("deletes by exact name", async () => {
    const [created] = await db
      .insert(exercises)
      .values({ userId, name: "テストシュラッグ", aliases: ["テストシュラグ"], bodyPart: "back" })
      .returning();

    const result = await deleteUserExercise(db, { userId, exercise: "テストシュラグ" });
    expect(result.status).toBe("deleted");

    const remaining = await db.select().from(exercises).where(eq(exercises.id, created.id));
    expect(remaining).toHaveLength(0);
  });
});
