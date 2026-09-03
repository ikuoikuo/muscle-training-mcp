import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users, workoutSets } from "../../src/db/schema";
import { logSets, deleteSet } from "../../src/domain/workouts";
import { eq } from "drizzle-orm";
import type { Db } from "../../src/db/client";

// Fixture name below is deliberately made up (テスト〜) so it never collides
// with the real exercise presets seeded by the migrations that run before
// every test file.
describe("deleteSet", () => {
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

  test("deletes a set owned by the user", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    const [row] = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));

    const result = await deleteSet(db, { userId, setId: row.id });
    expect(result.status).toBe("deleted");

    const remaining = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(remaining).toHaveLength(0);
  });

  test("returns the deleted set's content so it can be shown to the user", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    const [row] = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));

    const result = await deleteSet(db, { userId, setId: row.id });
    expect(result.status).toBe("deleted");
    if (result.status === "deleted" && result.scope === "set") {
      expect(result.exerciseName).toBe("テストベンチプレス");
      expect(result.weightKg).toBe(100);
      expect(result.reps).toBe(5);
      expect(result.performedOn).toBe("2026-08-17");
    }
  });

  test("returns the deleted set's duration_sec for a duration-measured exercise", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テストプランク",
      aliases: [],
      bodyPart: "core",
      measure: "duration",
    });
    await logSets(db, {
      userId,
      exercise: "テストプランク",
      weightKg: null,
      durationSec: 90,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    const [row] = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));

    const result = await deleteSet(db, { userId, setId: row.id });
    expect(result.status).toBe("deleted");
    if (result.status === "deleted" && result.scope === "set") {
      expect(result.durationSec).toBe(90);
      expect(result.reps).toBe(1);
    }
  });

  test("returns not_found and leaves the row intact when the set belongs to another user", async () => {
    const [otherUser] = await db
      .insert(users)
      .values({ email: `other-${Math.random()}@example.com` })
      .returning();
    await logSets(db, {
      userId: otherUser.id,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    const [row] = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, otherUser.id));

    const result = await deleteSet(db, { userId, setId: row.id });
    expect(result.status).toBe("not_found");

    const remaining = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, otherUser.id));
    expect(remaining).toHaveLength(1);
  });

  test("returns not_found for a non-existent set id", async () => {
    const result = await deleteSet(db, { userId, setId: 999999 });
    expect(result.status).toBe("not_found");
  });

  test("deletes by exercise alone, defaulting to the latest day and last set of that day", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      sets: 3,
      performedOn: "2026-08-10",
    });
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 110,
      reps: 4,
      sets: 2,
      performedOn: "2026-08-17",
    });

    const result = await deleteSet(db, { userId, exercise: "テストベンチ" });
    expect(result.status).toBe("deleted");
    if (result.status === "deleted" && result.scope === "set") {
      expect(result.performedOn).toBe("2026-08-17");
      expect(result.setIndex).toBe(2);
      expect(result.weightKg).toBe(110);
    }

    const remaining = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(remaining).toHaveLength(4);
  });

  test("deletes by exercise + performed_on, defaulting set_index to the last set of that day", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      sets: 3,
      performedOn: "2026-08-10",
    });
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 110,
      reps: 4,
      sets: 2,
      performedOn: "2026-08-17",
    });

    const result = await deleteSet(db, {
      userId,
      exercise: "テストベンチ",
      performedOn: "2026-08-10",
    });
    expect(result.status).toBe("deleted");
    if (result.status === "deleted" && result.scope === "set") {
      expect(result.performedOn).toBe("2026-08-10");
      expect(result.setIndex).toBe(3);
    }

    const remaining = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(remaining).toHaveLength(4);
  });

  test("deletes by exercise + set_index, targeting exactly that set", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      sets: 3,
      performedOn: "2026-08-10",
    });

    const result = await deleteSet(db, {
      userId,
      exercise: "テストベンチ",
      performedOn: "2026-08-10",
      setIndex: 1,
    });
    expect(result.status).toBe("deleted");
    if (result.status === "deleted" && result.scope === "set") {
      expect(result.setIndex).toBe(1);
    }

    const remaining = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(remaining).toHaveLength(2);
    expect(remaining.map((r) => r.setIndex).sort()).toEqual([2, 3]);
  });

  test("scope: day deletes every set for that exercise on that day, leaving other days/exercises untouched", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テストスクワット",
      aliases: [],
      bodyPart: "leg",
    });
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      sets: 3,
      performedOn: "2026-08-10",
    });
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 110,
      reps: 4,
      sets: 2,
      performedOn: "2026-08-11",
    });
    await logSets(db, {
      userId,
      exercise: "テストスクワット",
      weightKg: 80,
      reps: 6,
      sets: 2,
      performedOn: "2026-08-10",
    });

    const result = await deleteSet(db, {
      userId,
      exercise: "テストベンチ",
      performedOn: "2026-08-10",
      scope: "day",
    });
    expect(result.status).toBe("deleted");
    if (result.status === "deleted" && result.scope === "day") {
      expect(result.deletedCount).toBe(3);
      expect(result.sets).toHaveLength(3);
      expect(result.sets.map((s) => s.setIndex)).toEqual([1, 2, 3]);
    }

    const remaining = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(remaining).toHaveLength(4); // 2026-08-11 bench sets + 2026-08-10 squat sets
  });

  test("does not target another user's sets via fuzzy exercise targeting", async () => {
    const [otherUser] = await db
      .insert(users)
      .values({ email: `other-${Math.random()}@example.com` })
      .returning();
    await logSets(db, {
      userId: otherUser.id,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      performedOn: "2026-08-10",
    });

    const result = await deleteSet(db, { userId, exercise: "テストベンチ" });
    expect(result.status).toBe("not_found");

    const remaining = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, otherUser.id));
    expect(remaining).toHaveLength(1);
  });

  test("ambiguous exercise name deletes nothing and returns candidates", async () => {
    await db.insert(exercises).values([
      { userId: null, name: "テストミッドプレスA", aliases: [], bodyPart: "chest" },
      { userId: null, name: "テストミッドプレスB", aliases: [], bodyPart: "chest" },
    ]);
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      performedOn: "2026-08-10",
    });

    const result = await deleteSet(db, { userId, exercise: "テストミッドプレス" });
    expect(result.status).toBe("ambiguous");

    const remaining = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(remaining).toHaveLength(1);
  });
});
