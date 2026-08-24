import { describe, test, expect, beforeEach } from "vitest";
import { createWorkoutsApp } from "../../src/api/workouts";
import { testDb } from "../helpers/db";
import { testEnv } from "../helpers/env";
import { sessionCookieFor } from "../helpers/session";
import { exercises, users } from "../../src/db/schema";
import { logSets } from "../../src/domain/workouts";
import { todayInJst } from "../../src/domain/date";
import type { Db } from "../../src/db/client";

// Fixture name below is deliberately made up (テスト〜) so it never collides
// with the real exercise presets seeded by the migrations that run before
// every test file.
describe("workouts API", () => {
  let db: Db;
  let user: { id: number; email: string };
  let cookie: string;

  beforeEach(async () => {
    db = testDb();
    const [created] = await db
      .insert(users)
      .values({ email: `user-${Math.random()}@example.com` })
      .returning();
    user = created;
    cookie = await sessionCookieFor(user);
    await db.insert(exercises).values({
      userId: null,
      name: "テストベンチプレス",
      aliases: ["テストベンチ"],
      bodyPart: "chest",
    });
  });

  test("rejects requests without a session cookie", async () => {
    const app = createWorkoutsApp();
    const res = await app.request("https://ui.example.com/recent", {}, testEnv());
    expect(res.status).toBe(401);
    // FUJ-691 CI red/green demo: temporary intentional failure, reverted immediately after.
    expect(true).toBe(false);
  });

  test("GET /recent groups sets by day and attaches exercise names", async () => {
    // The /recent route reads the real clock, so this fixture must be anchored to
    // today rather than an absolute date - a hard-coded day silently falls out of
    // the rolling ?days window as the calendar advances (FUJ-691).
    const today = todayInJst(new Date());
    await logSets(db, {
      userId: user.id,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      sets: 2,
      performedOn: today,
    });

    const app = createWorkoutsApp();
    const res = await app.request(
      "https://ui.example.com/recent?days=7",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.days).toHaveLength(1);
    expect(body.days[0].performedOn).toBe(today);
    expect(body.days[0].entries).toHaveLength(2);
    expect(body.days[0].entries[0]).toMatchObject({ exerciseName: "テストベンチプレス" });
  });

  // Regression test for the PR #3 review's local repro (issuecomment-5323528639):
  // ?days=abc used to become NaN and silently return 200 with an empty result.
  test("GET /recent?days=abc returns 400 instead of a silent empty result", async () => {
    const app = createWorkoutsApp();
    const res = await app.request(
      "https://ui.example.com/recent?days=abc",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });
});
