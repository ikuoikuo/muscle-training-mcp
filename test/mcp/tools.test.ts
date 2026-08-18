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

  test("log_sets rejects reps:-5 instead of silently reporting bestReps:0", async () => {
    const { body } = await callTool(
      db,
      authInfoWith(userId, ["workouts:write"]),
      "log_sets",
      { exercise: "ベンチ", weight_kg: 100, reps: -5 },
    );
    expect(body.result?.isError ?? body.error !== undefined).toBe(true);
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
    expect(payload.bestAtWeight.maxReps).toBe(1);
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
      bestReps: { value: 10, isNewBest: true },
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
    expect(payload.bestAtWeight.maxReps).toBe(10);
  });
});
