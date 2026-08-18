import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users, workoutSets } from "../../src/db/schema";
import { logSets, updateSet } from "../../src/domain/workouts";
import { eq } from "drizzle-orm";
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
});
