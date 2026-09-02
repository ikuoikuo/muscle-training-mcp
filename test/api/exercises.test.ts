import { describe, test, expect, beforeEach } from "vitest";
import { createExercisesApp } from "../../src/api/exercises";
import { testDb } from "../helpers/db";
import { testEnv } from "../helpers/env";
import { sessionCookieFor } from "../helpers/session";
import { exercises, users } from "../../src/db/schema";
import { logSets } from "../../src/domain/workouts";
import type { Db } from "../../src/db/client";

// Fixture name below is deliberately made up (テスト〜) so it never collides
// with the real exercise presets seeded by the migrations that run before
// every test file.
describe("exercises API", () => {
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
    const app = createExercisesApp();
    const res = await app.request("https://ui.example.com/", {}, testEnv());
    expect(res.status).toBe(401);
  });

  test("GET / lists exercises visible to the user, filtered by query", async () => {
    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/?query=テストベンチ",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.exercises).toEqual([
      expect.objectContaining({ name: "テストベンチプレス", isCustom: false }),
    ]);
  });

  test("POST / creates a user-specific exercise", async () => {
    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ name: "テストケーブルフライ", bodyPart: "chest" }),
      },
      testEnv(),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({
      status: "created",
      exercise: { name: "テストケーブルフライ", isCustom: true },
    });
  });

  test("POST / returns 409 for a duplicate name", async () => {
    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ name: "テストベンチ", bodyPart: "chest" }),
      },
      testEnv(),
    );
    expect(res.status).toBe(409);
  });

  test("POST / returns 400 when required fields are missing", async () => {
    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ name: "名前だけ" }),
      },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });

  test("GET /history returns the best reps at a given weight", async () => {
    await logSets(db, {
      userId: user.id,
      exercise: "テストベンチ",
      weightKg: 100,
      reps: 3,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/history?exercise=テストベンチ&weight_kg=100",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.bestAtWeight).toMatchObject({ weightKg: 100, best: 3 });
  });

  test("GET /last-value returns the most recently logged weight and reps", async () => {
    await logSets(db, {
      userId: user.id,
      exercise: "テストベンチ",
      weightKg: 80,
      reps: 6,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/last-value?exercise=テストベンチ",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.lastValue).toMatchObject({ weightKg: 80, reps: 6 });
  });

  test("GET /last-value returns 404 for an unknown exercise", async () => {
    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/last-value?exercise=存在しない架空種目テスト",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(404);
  });

  test("GET /history?weight_kg=bodyweight filters to weight_kg IS NULL entries only", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テスト懸垂",
      aliases: ["テストプルアップ"],
      bodyPart: "back",
      equipment: "bodyweight",
    });
    await logSets(db, {
      userId: user.id,
      exercise: "テスト懸垂",
      weightKg: null,
      reps: 8,
      now: new Date("2026-08-10T03:00:00Z"),
    });
    await logSets(db, {
      userId: user.id,
      exercise: "テスト懸垂",
      weightKg: null,
      reps: 10,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/history?exercise=テスト懸垂&weight_kg=bodyweight",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.bestAtWeight).toMatchObject({ weightKg: null, best: 10 });
    expect(body.entries).toHaveLength(2);
    expect(body.entries.every((e: any) => e.weightKg === null)).toBe(true);
  });

  test("GET /history without weight_kg on a bodyweight exercise still resolves bestAtWeight", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テスト懸垂",
      aliases: ["テストプルアップ"],
      bodyPart: "back",
      equipment: "bodyweight",
    });
    await logSets(db, {
      userId: user.id,
      exercise: "テスト懸垂",
      weightKg: null,
      reps: 9,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/history?exercise=テスト懸垂",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.bestAtWeight).toMatchObject({ weightKg: null, best: 9 });
  });

  test("GET /last-value returns weightKg: null for a bodyweight exercise's last set", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テスト懸垂",
      aliases: ["テストプルアップ"],
      bodyPart: "back",
      equipment: "bodyweight",
    });
    await logSets(db, {
      userId: user.id,
      exercise: "テスト懸垂",
      weightKg: null,
      reps: 7,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/last-value?exercise=テスト懸垂",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.lastValue).toMatchObject({ weightKg: null, reps: 7 });
  });

  // FUJ-764: assist weight (negative weight_kg) history filtering.
  test("GET /history?weight_kg=-20 filters to that assist level only", async () => {
    await db.insert(exercises).values({
      userId: null,
      name: "テストアシストディップス",
      aliases: ["テストアシスト"],
      bodyPart: "chest",
      equipment: "bodyweight",
    });
    await logSets(db, {
      userId: user.id,
      exercise: "テストアシストディップス",
      weightKg: -20,
      reps: 5,
      now: new Date("2026-08-10T03:00:00Z"),
    });
    await logSets(db, {
      userId: user.id,
      exercise: "テストアシストディップス",
      weightKg: -10,
      reps: 8,
      now: new Date("2026-08-17T03:00:00Z"),
    });

    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/history?exercise=テストアシストディップス&weight_kg=-20",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].weightKg).toBe(-20);
    expect(body.bestAtWeight).toMatchObject({ weightKg: -20, best: 5 });
  });

  // Regression test for the PR #3 review's local repro (issuecomment-5323528639):
  // ?weight_kg=abc used to become NaN and silently return 200 with an empty result.
  test("GET /history?weight_kg=abc returns 400 instead of a silent empty result", async () => {
    const app = createExercisesApp();
    const res = await app.request(
      "https://ui.example.com/history?exercise=テストベンチ&weight_kg=abc",
      { headers: { cookie } },
      testEnv(),
    );
    expect(res.status).toBe(400);
  });
});
