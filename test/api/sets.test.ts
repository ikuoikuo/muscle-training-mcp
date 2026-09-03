import { describe, test, expect, beforeEach } from "vitest";
import { createSetsApp } from "../../src/api/sets";
import { testDb } from "../helpers/db";
import { testEnv } from "../helpers/env";
import { sessionCookieFor } from "../helpers/session";
import { exercises, users, workoutSets } from "../../src/db/schema";
import { logSets } from "../../src/domain/workouts";
import { eq } from "drizzle-orm";
import type { Db } from "../../src/db/client";

// Fixture name below is deliberately made up (テスト〜) so it never collides
// with the real exercise presets seeded by the migrations that run before
// every test file.
describe("sets API", () => {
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
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
      testEnv(),
    );
    expect(res.status).toBe(401);
  });

  test("POST / logs sets and returns the resolved exercise name", async () => {
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テストベンチ", weightKg: 100, reps: [5, 4, 3] }),
      },
      testEnv(),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ status: "logged", exerciseName: "テストベンチプレス", setsInserted: 3 });
  });

  test("POST / returns 400 when required fields are missing", async () => {
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      { method: "POST", headers: { cookie, "content-type": "application/json" }, body: "{}" },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("DELETE /:id removes a set owned by the caller", async () => {
    await logSets(db, {
      userId: user.id,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      now: new Date("2026-08-17T03:00:00Z"),
    });
    const [row] = await db.select().from(workoutSets).where(eq(workoutSets.userId, user.id));

    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${row.id}`,
      { method: "DELETE", headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(204);

    const remaining = await db.select().from(workoutSets).where(eq(workoutSets.userId, user.id));
    expect(remaining).toHaveLength(0);
  });

  test("DELETE /:id removes a set logged on a past date", async () => {
    await logSets(db, {
      userId: user.id,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      performedOn: "2026-08-01",
    });
    const [row] = await db.select().from(workoutSets).where(eq(workoutSets.userId, user.id));

    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${row.id}`,
      { method: "DELETE", headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(204);

    const remaining = await db.select().from(workoutSets).where(eq(workoutSets.userId, user.id));
    expect(remaining).toHaveLength(0);
  });

  test("DELETE /:id returns 404 for another user's set", async () => {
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

    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${row.id}`,
      { method: "DELETE", headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(404);
  });

  test("GET /today returns today's sets with exercise names attached", async () => {
    await logSets(db, {
      userId: user.id,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      now: new Date(),
    });

    const app = createSetsApp();
    const res = await app.request("https://ui.example.com/today", { headers: { cookie } }, testEnv());
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({ exerciseName: "テストベンチプレス", weightKg: 100, reps: 5 });
    expect(typeof body.entries[0].id).toBe("number");
  });

  test("GET /today?date= returns only that day, so a past date shows its own sets", async () => {
    await logSets(db, { userId: user.id, exercise: "テストベンチ", weightKg: 100, reps: 5 });
    await logSets(db, {
      userId: user.id,
      exercise: "テストベンチ",
      weightKg: 60,
      reps: 12,
      performedOn: "2026-08-01",
    });

    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/today?date=2026-08-01",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({ weightKg: 60, reps: 12 });
  });

  test("GET /today?date= rejects a day that does not exist on the calendar", async () => {
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/today?date=2026-02-30",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("POST / rejects an impossible performedOn instead of storing it verbatim", async () => {
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          exercise: "テストベンチ",
          weightKg: 100,
          reps: 5,
          performedOn: "2026-11-31",
        }),
      },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("POST / accepts an omitted weightKg as a bodyweight set", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テスト懸垂",
      aliases: ["テストプルアップ"],
      bodyPart: "back",
      equipment: "bodyweight",
    });

    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テスト懸垂", reps: 10 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(201);

    const rows = await db.select().from(workoutSets).where(eq(workoutSets.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].weightKg).toBeNull();
  });

  test("POST / accepts weightKg: null as a bodyweight set", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テスト懸垂",
      aliases: ["テストプルアップ"],
      bodyPart: "back",
      equipment: "bodyweight",
    });

    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テスト懸垂", weightKg: null, reps: 10 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(201);
  });

  test("POST / still returns 400 when reps is missing, even without a weight", async () => {
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テストベンチ" }),
      },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  // Regression tests for the PR #3 review's local repro (issuecomment-5323528639): these all
  // used to reach the domain layer unvalidated and either 500 or silently save a bad row.
  test("POST / returns 400 for an empty reps array instead of 500", async () => {
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テストベンチ", weightKg: 100, reps: [] }),
      },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("POST / returns 400 for sets: 0 instead of 500", async () => {
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テストベンチ", weightKg: 100, reps: 5, sets: 0 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("POST / returns 400 for negative reps instead of saving an invalid row", async () => {
    const app = createSetsApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テストベンチ", weightKg: 100, reps: -5 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(400);

    const rows = await db.select().from(workoutSets).where(eq(workoutSets.userId, user.id));
    expect(rows).toHaveLength(0);
  });

  async function loggedSetId(): Promise<number> {
    await logSets(db, {
      userId: user.id,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 5,
      performedOn: "2026-08-10",
    });
    const [row] = await db.select().from(workoutSets).where(eq(workoutSets.userId, user.id));
    return row.id;
  }

  test("PATCH /:id updates weightKg", async () => {
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ weightKg: 110 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ status: "updated", weightKg: 110 });
  });

  test("PATCH /:id updates reps", async () => {
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ reps: 8 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ status: "updated", reps: 8 });
  });

  test("PATCH /:id updates performedOn", async () => {
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ performedOn: "2026-08-11" }),
      },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ status: "updated", performedOn: "2026-08-11" });
  });

  test("PATCH /:id updates exercise", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テストスクワット",
      aliases: [],
      bodyPart: "leg",
    });
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テストスクワット" }),
      },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ status: "updated", exerciseName: "テストスクワット" });
  });

  test("PATCH /:id leaves weightKg unchanged when the key is omitted", async () => {
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ reps: 6 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ status: "updated", weightKg: 100 });
  });

  test("PATCH /:id switches to bodyweight when weightKg is explicitly null", async () => {
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ weightKg: null }),
      },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ status: "updated", weightKg: null });
  });

  test("PATCH /:id returns 400 when no fields are given", async () => {
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: "{}",
      },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("PATCH /:id returns 400 for an invalid body", async () => {
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ reps: -5 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("PATCH /:id returns 404 for another user's set", async () => {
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

    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${row.id}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ reps: 10 }),
      },
      testEnv(),
    );
    expect(res.status).toBe(404);

    const untouched = await db
      .select()
      .from(workoutSets)
      .where(eq(workoutSets.userId, otherUser.id));
    expect(untouched[0].reps).toBe(5);
  });

  test("PATCH /:id returns 409 with candidates when exercise is ambiguous", async () => {
    await db.insert(exercises).values([
      { userId: null, name: "テストミッドプレスA", aliases: [], bodyPart: "chest" },
      { userId: null, name: "テストミッドプレスB", aliases: [], bodyPart: "chest" },
    ]);
    const setId = await loggedSetId();
    const app = createSetsApp();
    const res = await app.request(
      `https://ui.example.com/${setId}`,
      {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ exercise: "テストミッドプレス" }),
      },
      testEnv(),
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as any;
    expect(body.status).toBe("ambiguous");
    expect(body.candidates).toHaveLength(2);
  });
});
