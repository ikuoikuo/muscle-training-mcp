import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "./helpers/db";
import { users } from "../src/db/schema";
import { logSets, getExerciseHistory } from "../src/domain/workouts";
import { resolveExercise } from "../src/domain/exercises";
import type { Db } from "../src/db/client";

// These exercise migrations (including the exercise preset seed) are applied
// automatically for every test worker, so this file exercises the v1
// acceptance conditions from docs/design.md section 1 against the real seed
// data instead of a hand-built fixture.
describe("v1 acceptance conditions", () => {
  let db: Db;
  let userId: number;

  beforeEach(async () => {
    db = testDb();
    const [user] = await db
      .insert(users)
      .values({ email: `user-${Math.random()}@example.com` })
      .returning();
    userId = user.id;
  });

  test('"ベンチ" resolves to the preset "ベンチプレス"', async () => {
    const result = await resolveExercise(db, { userId, query: "ベンチ" });
    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.exercise.name).toBe("ベンチプレス");
    }
  });

  test('logging "ベンチ100kg 1回" then asking the max reps at 100kg returns 1', async () => {
    const logResult = await logSets(db, {
      userId,
      exercise: "ベンチ",
      weightKg: 100,
      reps: 1,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    expect(logResult.status).toBe("logged");

    const history = await getExerciseHistory(db, {
      userId,
      exercise: "ベンチ",
      weightKg: 100,
    });
    expect(history.status).toBe("resolved");
    if (history.status === "resolved") {
      expect(history.bestAtWeight?.maxReps).toBe(1);
    }
  });
});
