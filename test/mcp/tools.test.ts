import { describe, test, expect, beforeEach } from "vitest";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { testDb } from "../helpers/db";
import { buildMcpServer } from "../../src/mcp/server";
import { users } from "../../src/db/schema";
import type { Db } from "../../src/db/client";

function authInfoWith(userId: number, scopes: string[]): AuthInfo {
  return {
    token: "test-token",
    clientId: "test-client",
    scopes,
    extra: { userId },
  };
}

async function callTool(
  db: Db,
  authInfo: AuthInfo | undefined,
  name: string,
  args: Record<string, unknown>,
) {
  const handler = createMcpHandler((ctx) => buildMcpServer(db, ctx.authInfo), {
    legacy: "stateless",
  });
  const request = new Request("https://mcp.example.com/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  const res = await handler.fetch(request, { authInfo });
  const rawText = await res.text();
  const contentType = res.headers.get("content-type") ?? "";
  const jsonText = contentType.includes("text/event-stream")
    ? rawText
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice("data: ".length))
        .join("")
    : rawText;
  const body = JSON.parse(jsonText) as {
    result?: { content: { type: string; text: string }[]; isError?: boolean };
    error?: { code: number; message: string };
  };
  return { status: res.status, body };
}

describe("MCP tools boundary", () => {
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

  test("log_sets logs a valid set", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100, reps: 1 },
    );
    expect(body.error).toBeUndefined();
    expect(body.result?.isError).toBeFalsy();
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({ status: "logged", exerciseName: "ベンチプレス" });
  });

  test("log_sets rejects sets:0 with a meaningful error instead of crashing", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100, reps: 1, sets: 0 },
    );
    expect(body.result?.isError ?? body.error !== undefined).toBe(true);
  });

  test("log_sets rejects reps:[] with a meaningful error instead of crashing", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100, reps: [] },
    );
    expect(body.result?.isError ?? body.error !== undefined).toBe(true);
  });

  test("log_sets rejects reps:-5 instead of silently reporting best:0", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100, reps: -5 },
    );
    expect(body.result?.isError ?? body.error !== undefined).toBe(true);
  });

  // FUJ-764: reps and duration_sec are mutually exclusive and exactly one is required.
  test("log_sets rejects passing both reps and duration_sec", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100, reps: 5, duration_sec: 30 },
    );
    expect(body.result?.isError ?? body.error !== undefined).toBe(true);
  });

  test("log_sets rejects passing neither reps nor duration_sec", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100 },
    );
    expect(body.result?.isError ?? body.error !== undefined).toBe(true);
  });

  test("log_sets rejects a negative weight_kg on a non-bodyweight exercise", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: -20, reps: 5 },
    );
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content[0].text).toContain("negative weight_kg is only allowed for bodyweight exercises");
  });

  test("log_sets logs duration_sec against a real duration-measured preset", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "プランク", duration_sec: 60 },
    );
    expect(body.error).toBeUndefined();
    expect(body.result?.isError).toBeFalsy();
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({ status: "logged", exerciseName: "プランク" });
    expect(payload.best).toEqual({ measure: "duration", value: 60, isNewBest: true });
  });

  test("log_sets rejects reps for a duration-measured exercise", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "プランク", reps: 10 },
    );
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content[0].text).toContain("this exercise is measured by duration");
  });

  test("log_sets without workouts:write scope is rejected", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:read"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100, reps: 1 },
    );
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content[0].text).toContain("insufficient_scope");
  });

  test('logging "ベンチ100kg 1回" then asking max reps at 100kg returns 1 via get_exercise_history', async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 100,
      reps: 1,
    });
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:read"]),
      "get_exercise_history",
      { exercise: "ベンチ", weight_kg: 100 },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.bestAtWeight.best).toBe(1);
  });

  test('logging "懸垂10回" with weight_kg omitted records a bodyweight set', async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "懸垂", reps: 10 },
    );
    expect(body.error).toBeUndefined();
    expect(body.result?.isError).toBeFalsy();
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({
      status: "logged",
      exerciseName: "チンニング",
      best: { measure: "reps", value: 10, isNewBest: true },
    });
  });

  test('logging "懸垂" with weight_kg explicitly null also records a bodyweight set', async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "懸垂", weight_kg: null, reps: 6 },
    );
    expect(body.error).toBeUndefined();
    expect(body.result?.isError).toBeFalsy();
  });

  test('"懸垂は何回できる？" (get_exercise_history without weight_kg) returns the best bodyweight reps', async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "懸垂",
      reps: 8,
    });
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "懸垂",
      reps: 10,
    });
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:read"]),
      "get_exercise_history",
      { exercise: "懸垂" },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.bestAtWeight.weightKg).toBeNull();
    expect(payload.bestAtWeight.best).toBe(10);
  });

  test("get_recent_workouts entries include exerciseName", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 100,
      reps: 1,
    });
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:read"]),
      "get_recent_workouts",
      {},
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.days[0].entries[0].exerciseName).toBe("ベンチプレス");
  });

  test("list_exercises returns id and isCustom", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:read"]),
      "list_exercises",
      { query: "ベンチプレス" },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.exercises[0]).toMatchObject({
      name: "ベンチプレス",
      isCustom: false,
    });
    expect(typeof payload.exercises[0].id).toBe("number");
  });

  for (const [tool, args] of [
    ["create_exercise", { name: "テスト新種目write", body_part: "chest" }],
    ["delete_exercise", { exercise: "テスト新種目write" }],
    ["update_set", { set_id: 1, reps: 5 }],
    ["delete_set", { set_id: 1 }],
  ] as const) {
    test(`${tool} without workouts:write scope is rejected`, async () => {
      const { body } = await callTool(db, authInfoWith(userId, ["workouts:read"]), tool, args);
      expect(body.result?.isError).toBe(true);
      expect(body.result?.content[0].text).toContain("insufficient_scope");
    });
  }

  test("create_exercise creates a user exercise, including a bodyweight one", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "create_exercise",
      { name: "テストディップスMCP", body_part: "chest", equipment: "bodyweight" },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("created");
    expect(payload.exercise).toMatchObject({
      name: "テストディップスMCP",
      equipment: "bodyweight",
      isCustom: true,
    });
    expect(typeof payload.exercise.id).toBe("number");
  });

  test("create_exercise returns the existing exercise on duplicate instead of creating one", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テスト重複種目MCP",
      body_part: "chest",
    });
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "create_exercise",
      { name: "テスト重複種目MCP", body_part: "chest" },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("duplicate");

    const listed = await callTool(db, authInfoWith(userId, ["workouts:read"]), "list_exercises", {
      query: "テスト重複種目MCP",
    });
    const listedPayload = JSON.parse(listed.body.result!.content[0].text);
    expect(listedPayload.exercises).toHaveLength(1);
  });

  test("delete_exercise deletes a user-added exercise", async () => {
    const created = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "create_exercise",
      { name: "テスト削除種目MCP", body_part: "chest" },
    );
    const createdPayload = JSON.parse(created.body.result!.content[0].text);

    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "delete_exercise",
      { exercise_id: createdPayload.exercise.id },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("deleted");
  });

  test("delete_exercise refuses to delete a preset exercise", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "delete_exercise",
      { exercise: "ベンチプレス" },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("preset_not_deletable");
  });

  test("delete_exercise deletes on a fuzzy substring-only match, same as log_sets's resolution", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テストジグザグプレスMCP",
      body_part: "chest",
      aliases: ["テストジグザグMCP"],
    });

    // "ジグザグMCP" is only a substring match against the name/alias above. delete_exercise now
    // resolves the same way log_sets does (FUJ-684) instead of requiring an exact match.
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "delete_exercise",
      { exercise: "ジグザグMCP" },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("deleted");
  });

  test("delete_exercise returns candidates instead of deleting when a fuzzy match is ambiguous", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テストミッドプレスAMCP",
      body_part: "chest",
    });
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テストミッドプレスBMCP",
      body_part: "chest",
    });

    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "delete_exercise",
      { exercise: "テストミッドプレス" },
    );
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("ambiguous");
    expect(payload.candidates).toHaveLength(2);
  });

  test("delete_exercise refuses to delete an exercise with logged sets unless force:true", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テストサイドレイズMCP",
      body_part: "shoulder",
    });
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "テストサイドレイズMCP",
      weight_kg: 10,
      reps: 12,
    });

    const refused = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "delete_exercise",
      { exercise: "テストサイドレイズMCP" },
    );
    const refusedPayload = JSON.parse(refused.body.result!.content[0].text);
    expect(refusedPayload.status).toBe("has_sets");
    expect(refusedPayload.setsCount).toBe(1);

    const forced = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "delete_exercise",
      { exercise: "テストサイドレイズMCP", force: true },
    );
    const forcedPayload = JSON.parse(forced.body.result!.content[0].text);
    expect(forcedPayload.status).toBe("deleted");
    expect(forcedPayload.deletedSets).toBe(1);
  });

  async function loggedSetId(): Promise<number> {
    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 100,
      reps: 5,
      performed_on: "2026-08-10",
    });
    expect(body.result?.isError).toBeFalsy();
    const history = await callTool(
      db,
      authInfoWith(userId, ["workouts:read"]),
      "get_exercise_history",
      { exercise: "ベンチ", weight_kg: 100 },
    );
    const payload = JSON.parse(history.body.result!.content[0].text);
    return payload.entries[0].id;
  }

  test("update_set edits weight_kg, reps, performed_on, and exercise", async () => {
    const setId = await loggedSetId();
    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      set_id: setId,
      weight_kg: 110,
      reps: 6,
      performed_on: "2026-08-11",
      exercise: "スクワット",
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({
      status: "updated",
      exerciseName: "スクワット",
      weightKg: 110,
      reps: 6,
      performedOn: "2026-08-11",
    });
  });

  test("update_set with weight_kg: null switches the set to bodyweight", async () => {
    const setId = await loggedSetId();
    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      set_id: setId,
      weight_kg: null,
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("updated");
    expect(payload.weightKg).toBeNull();
  });

  // The tool distinguishes "weight_kg omitted" from "weight_kg: null" by key presence on the
  // zod-parsed args. If that ever regresses to `weight_kg ?? null`, editing only the reps would
  // silently turn a 100kg set into a bodyweight one — so assert the weight survives.
  test("update_set with weight_kg omitted leaves the weight unchanged", async () => {
    const setId = await loggedSetId();
    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      set_id: setId,
      reps: 8,
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({ status: "updated", reps: 8, weightKg: 100 });
  });

  test("update_set targets a set via target_exercise, defaulting to the latest day and last set", async () => {
    await loggedSetId(); // 2026-08-10
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 110,
      reps: 4,
      performed_on: "2026-08-17",
    });

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      target_exercise: "ベンチ",
      reps: 9,
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({
      status: "updated",
      performedOn: "2026-08-17",
      weightKg: 110,
      reps: 9,
    });
  });

  test("update_set with target_exercise + performed_on + set_index targets exactly that set", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 100,
      reps: 5,
      sets: 3,
      performed_on: "2026-08-10",
    });

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      target_exercise: "ベンチ",
      performed_on: "2026-08-10",
      set_index: 1,
      reps: 9,
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({ status: "updated", setIndex: 1, reps: 9 });
  });

  test("update_set with an ambiguous target_exercise changes nothing and returns candidates", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テストミッドプレスAMCP",
      body_part: "chest",
    });
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テストミッドプレスBMCP",
      body_part: "chest",
    });

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      target_exercise: "テストミッドプレス",
      reps: 9,
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("ambiguous");
  });

  test("update_set rejects a call with no fields to change", async () => {
    const setId = await loggedSetId();
    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      set_id: setId,
    });
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content[0].text).toContain("no fields");
  });

  // FUJ-764: reps and duration_sec are mutually exclusive on update_set too.
  test("update_set rejects passing both reps and duration_sec", async () => {
    const setId = await loggedSetId();
    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      set_id: setId,
      reps: 5,
      duration_sec: 30,
    });
    expect(body.result?.isError).toBe(true);
  });

  test("update_set cannot edit another user's set", async () => {
    const [otherUser] = await db
      .insert(users)
      .values({ email: `other-${Math.random()}@example.com` })
      .returning();
    const otherLog = await callTool(
      db,
      authInfoWith(otherUser.id, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100, reps: 5 },
    );
    expect(otherLog.body.result?.isError).toBeFalsy();
    const otherHistory = await callTool(
      db,
      authInfoWith(otherUser.id, ["workouts:read"]),
      "get_exercise_history",
      { exercise: "ベンチ", weight_kg: 100 },
    );
    const otherPayload = JSON.parse(otherHistory.body.result!.content[0].text);
    const otherSetId = otherPayload.entries[0].id;

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "update_set", {
      set_id: otherSetId,
      reps: 1,
    });
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content[0].text).toContain("not found");
  });

  test("delete_set deletes a set and returns its content", async () => {
    const setId = await loggedSetId();
    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "delete_set", {
      set_id: setId,
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({
      status: "deleted",
      exerciseName: "ベンチプレス",
      weightKg: 100,
      reps: 5,
      performedOn: "2026-08-10",
    });
  });

  test("delete_set on a non-existent id returns not_found", async () => {
    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "delete_set", {
      set_id: 999999,
    });
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content[0].text).toContain("not found");
  });

  test("delete_set cannot delete another user's set", async () => {
    const [otherUser] = await db
      .insert(users)
      .values({ email: `other-${Math.random()}@example.com` })
      .returning();
    await callTool(db, authInfoWith(otherUser.id, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 100,
      reps: 5,
    });
    const otherHistory = await callTool(
      db,
      authInfoWith(otherUser.id, ["workouts:read"]),
      "get_exercise_history",
      { exercise: "ベンチ", weight_kg: 100 },
    );
    const otherPayload = JSON.parse(otherHistory.body.result!.content[0].text);
    const otherSetId = otherPayload.entries[0].id;

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "delete_set", {
      set_id: otherSetId,
    });
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content[0].text).toContain("not found");
  });

  test("delete_set targets a set via exercise, defaulting to the latest day and last set", async () => {
    await loggedSetId(); // 2026-08-10
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 110,
      reps: 4,
      performed_on: "2026-08-17",
    });

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "delete_set", {
      exercise: "ベンチ",
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({
      status: "deleted",
      scope: "set",
      performedOn: "2026-08-17",
      weightKg: 110,
    });
  });

  test("delete_set with exercise + performed_on + set_index targets exactly that set", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 100,
      reps: 5,
      sets: 3,
      performed_on: "2026-08-10",
    });

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "delete_set", {
      exercise: "ベンチ",
      performed_on: "2026-08-10",
      set_index: 1,
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload).toMatchObject({ status: "deleted", scope: "set", setIndex: 1 });
  });

  test("delete_set with scope: day deletes every set for that exercise on that day", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 100,
      reps: 5,
      sets: 3,
      performed_on: "2026-08-10",
    });
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 110,
      reps: 4,
      performed_on: "2026-08-11",
    });

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "delete_set", {
      exercise: "ベンチ",
      performed_on: "2026-08-10",
      scope: "day",
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("deleted");
    expect(payload.scope).toBe("day");
    expect(payload.deletedCount).toBe(3);
    expect(payload.sets).toHaveLength(3);

    const remainingHistory = await callTool(
      db,
      authInfoWith(userId, ["workouts:read"]),
      "get_exercise_history",
      { exercise: "ベンチ" },
    );
    const remainingPayload = JSON.parse(remainingHistory.body.result!.content[0].text);
    expect(remainingPayload.entries).toHaveLength(1);
    expect(remainingPayload.entries[0].performedOn).toBe("2026-08-11");
  });

  test("delete_set cannot target another user's set via fuzzy exercise", async () => {
    const [otherUser] = await db
      .insert(users)
      .values({ email: `other-${Math.random()}@example.com` })
      .returning();
    await callTool(db, authInfoWith(otherUser.id, ["workouts:write"]), "log_sets", {
      exercise: "ベンチ",
      weight_kg: 100,
      reps: 5,
    });

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "delete_set", {
      exercise: "ベンチ",
    });
    expect(body.result?.isError).toBe(true);
    expect(body.result?.content[0].text).toContain("not found");
  });

  test("delete_set with an ambiguous exercise deletes nothing and returns candidates", async () => {
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テストミッドプレスAMCP",
      body_part: "chest",
    });
    await callTool(db, authInfoWith(userId, ["workouts:write"]), "create_exercise", {
      name: "テストミッドプレスBMCP",
      body_part: "chest",
    });

    const { body } = await callTool(db, authInfoWith(userId, ["workouts:write"]), "delete_set", {
      exercise: "テストミッドプレス",
    });
    const payload = JSON.parse(body.result!.content[0].text);
    expect(payload.status).toBe("ambiguous");
  });
});
