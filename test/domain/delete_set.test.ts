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
    if (result.status === "deleted") {
      expect(result.exerciseName).toBe("テストベンチプレス");
      expect(result.weightKg).toBe(100);
      expect(result.reps).toBe(5);
      expect(result.performedOn).toBe("2026-08-17");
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
});
