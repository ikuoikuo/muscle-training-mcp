import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users, workoutSets } from "../../src/db/schema";
import { logSets, updateSet } from "../../src/domain/workouts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../../src/db/client";

// Fixture names below are deliberately made up (テスト〜) so they never
// collide with the real exercise presets seeded by the migrations that run
// before every test file.
describe("updateSet", () => {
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
    await db.insert(exercises).values({
      userId: null,
      name: "テストスクワット",
      aliases: [],
      bodyPart: "leg",
    });
  });

  async function loggedSetId(): Promise<number> {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      performedOn: "2026-08-10",
    });
    const [row] = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    return row.id;
  }

  test("updates weight_kg", async () => {
    const setId = await loggedSetId();
    const result = await updateSet(db, { userId, setId, weightKg: 110 });
    expect(result.status).toBe("updated");
    if (result.status === "updated") expect(result.weightKg).toBe(110);
  });

  test("updates reps", async () => {
    const setId = await loggedSetId();
    const result = await updateSet(db, { userId, setId, reps: 8 });
    expect(result.status).toBe("updated");
    if (result.status === "updated") expect(result.reps).toBe(8);
  });

  test("updates performed_on", async () => {
    const setId = await loggedSetId();
    const result = await updateSet(db, { userId, setId, performedOn: "2026-08-11" });
    expect(result.status).toBe("updated");
    if (result.status === "updated") expect(result.performedOn).toBe("2026-08-11");
  });

  test("updates exercise", async () => {
    const setId = await loggedSetId();
    const result = await updateSet(db, { userId, setId, exercise: "テストスクワット" });
    expect(result.status).toBe("updated");
    if (result.status === "updated") expect(result.exerciseName).toBe("テストスクワット");
  });

  test("weight_kg: null switches the set to bodyweight", async () => {
    const setId = await loggedSetId();
    const result = await updateSet(db, { userId, setId, weightKg: null });
    expect(result.status).toBe("updated");
    if (result.status === "updated") expect(result.weightKg).toBeNull();
  });

  test("omitting weight_kg leaves the existing value unchanged", async () => {
    const setId = await loggedSetId();
    const result = await updateSet(db, { userId, setId, reps: 6 });
    expect(result.status).toBe("updated");
    if (result.status === "updated") expect(result.weightKg).toBe(100);
  });

  test("rejects updating another user's set", async () => {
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
    const [row] = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, otherUser.id));

    const result = await updateSet(db, { userId, setId: row.id, reps: 10 });
    expect(result.status).toBe("not_found");

    const untouched = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, otherUser.id));
    expect(untouched[0].reps).toBe(5);
  });

  test("returns no_fields when nothing to change is given", async () => {
    const setId = await loggedSetId();
    const result = await updateSet(db, { userId, setId });
    expect(result.status).toBe("no_fields");
  });

  test("moving to a new performed_on re-numbers set_index to the end of the destination day", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      performedOn: "2026-08-11",
    });
    const setId = await loggedSetId(); // logs a second set on 2026-08-10

    const result = await updateSet(db, { userId, setId, performedOn: "2026-08-11" });
    expect(result.status).toBe("updated");
    if (result.status === "updated") {
      expect(result.setIndex).toBe(2);
    }
  });

  test("updates by target_exercise alone, defaulting to the latest day and last set of that day", async () => {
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

    const result = await updateSet(db, { userId, targetExercise: "テストベンチ", reps: 9 });
    expect(result.status).toBe("updated");
    if (result.status === "updated") {
      expect(result.performedOn).toBe("2026-08-17");
      expect(result.setIndex).toBe(2);
      expect(result.reps).toBe(9);
      expect(result.weightKg).toBe(110);
    }
  });

  test("updates by target_exercise + performed_on, defaulting set_index to the last set of that day", async () => {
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

    const result = await updateSet(db, {
      userId,
      targetExercise: "テストベンチ",
      performedOn: "2026-08-10",
      reps: 9,
    });
    expect(result.status).toBe("updated");
    if (result.status === "updated") {
      expect(result.performedOn).toBe("2026-08-10");
      expect(result.setIndex).toBe(3);
      expect(result.reps).toBe(9);
    }
  });

  test("updates by target_exercise + set_index, targeting exactly that set", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      sets: 3,
      performedOn: "2026-08-10",
    });

    const result = await updateSet(db, {
      userId,
      targetExercise: "テストベンチ",
      performedOn: "2026-08-10",
      setIndex: 1,
      reps: 9,
    });
    expect(result.status).toBe("updated");
    if (result.status === "updated") {
      expect(result.setIndex).toBe(1);
      expect(result.reps).toBe(9);
    }

    const untouched = await db
      .select()
      .from(workoutSets)
      .where(and(eq(workoutSets.userId, userId), eq(workoutSets.setIndex, 2)));
    expect(untouched[0].reps).toBe(5);
  });

  test("omitting weight_kg leaves the value unchanged when targeting by target_exercise", async () => {
    await logSets(db, {
      userId,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      performedOn: "2026-08-10",
    });

    const result = await updateSet(db, { userId, targetExercise: "テストベンチ", reps: 6 });
    expect(result.status).toBe("updated");
    if (result.status === "updated") expect(result.weightKg).toBe(100);
  });

  test("does not target another user's sets via target_exercise", async () => {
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

    const result = await updateSet(db, { userId, targetExercise: "テストベンチ", reps: 10 });
    expect(result.status).toBe("not_found");

    const untouched = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, otherUser.id));
    expect(untouched[0].reps).toBe(5);
  });

  test("ambiguous target_exercise changes nothing and returns candidates", async () => {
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

    const result = await updateSet(db, {
      userId,
      targetExercise: "テストミッドプレス",
      reps: 10,
    });
    expect(result.status).toBe("ambiguous");

    const untouched = await db.select().from(workoutSets).where(eq(workoutSets.userId, userId));
    expect(untouched[0].reps).toBe(5);
  });
});
