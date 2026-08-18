import { describe, test, expect, beforeEach } from "vitest";
import { testDb } from "../helpers/db";
import { exercises, users } from "../../src/db/schema";
import { createUserExercise, listExercises } from "../../src/domain/exercises";
import type { Db } from "../../src/db/client";

// Fixture name below is deliberately made up (テスト〜) so it never collides
// with the real exercise presets seeded by the migrations that run before
// every test file.
describe("createUserExercise", () => {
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
    await db.insert(exercises).values({
      userId: null,
      name: "テストベンチプレス",
      aliases: ["テストベンチ"],
      bodyPart: "chest",
    });
  });

  test("creates an exercise scoped to the user and makes it visible via listExercises", async () => {
    const result = await createUserExercise(db, {
      userId,
      name: "テストケーブルフライ",
      bodyPart: "chest",
    });
    expect(result.status).toBe("created");
    if (result.status === "created") {
      expect(result.exercise.userId).toBe(userId);
      expect(result.exercise.aliases).toEqual([]);
    }

    const visible = await listExercises(db, { userId, query: "テストケーブルフライ" });
    expect(visible.map((e) => e.name)).toEqual(["テストケーブルフライ"]);

    const notVisible = await listExercises(db, { userId: otherUserId, query: "テストケーブルフライ" });
    expect(notVisible).toHaveLength(0);
  });

  test("rejects a name that collides with an existing exercise or alias visible to the user", async () => {
    const result = await createUserExercise(db, {
      userId,
      name: "テストベンチ",
      bodyPart: "chest",
    });
    expect(result.status).toBe("duplicate");
    if (result.status === "duplicate") {
      expect(result.existing.name).toBe("テストベンチプレス");
    }
  });

  test("creates a bodyweight exercise (docs/design.md §5.1)", async () => {
    const result = await createUserExercise(db, {
      userId,
      name: "テストディップス",
      bodyPart: "chest",
      equipment: "bodyweight",
    });
    expect(result.status).toBe("created");
    if (result.status === "created") {
      expect(result.exercise.equipment).toBe("bodyweight");
    }
  });
});
