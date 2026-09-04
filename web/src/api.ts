import type { Exercise, HistoryEntry, LastValue, SessionUser, WorkoutDay } from "./types";

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => undefined);
  if (!res.ok && res.status !== 404 && res.status !== 409) {
    throw new ApiError(res.status, (body as { error?: string })?.error ?? `HTTP ${res.status}`);
  }
  return body as T;
}

export { ApiError };

export async function getSession(): Promise<{ authenticated: boolean; user?: SessionUser }> {
  const res = await fetch("/api/auth/session");
  if (res.status === 401) return { authenticated: false };
  return res.json();
}

export async function logout(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" });
}

export async function listExercises(query?: string): Promise<Exercise[]> {
  const qs = query ? `?query=${encodeURIComponent(query)}` : "";
  const data = await request<{ exercises: Exercise[] }>(`/exercises${qs}`);
  return data.exercises;
}

export type CreateExerciseResult =
  | { status: "created"; exercise: Exercise }
  | { status: "duplicate"; exercise: Exercise };

export async function createExercise(input: {
  name: string;
  bodyPart: string;
  aliases?: string[];
  equipment?: string;
}): Promise<CreateExerciseResult> {
  return request<CreateExerciseResult>("/exercises", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type ExerciseHistoryResult =
  | {
      status: "resolved";
      exerciseName: string;
      entries: HistoryEntry[];
      bestAtWeight?: {
        weightKg: number | null;
        measure: "reps" | "duration";
        best: number;
        lastPerformedOn: string;
      };
    }
  | { status: "not_found" }
  | { status: "ambiguous"; candidates: Exercise[] };

export async function getExerciseHistory(
  exercise: string,
  opts?: { weightKg?: number | "bodyweight"; limit?: number },
): Promise<ExerciseHistoryResult> {
  const params = new URLSearchParams({ exercise });
  if (opts?.weightKg !== undefined) params.set("weight_kg", String(opts.weightKg));
  if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
  return request<ExerciseHistoryResult>(`/exercises/history?${params.toString()}`);
}

export type LastValueResult =
  | { status: "resolved"; exerciseName: string; lastValue: LastValue }
  | { status: "not_found" }
  | { status: "ambiguous"; candidates: Exercise[] };

export async function getLastValue(exercise: string): Promise<LastValueResult> {
  return request<LastValueResult>(`/exercises/last-value?exercise=${encodeURIComponent(exercise)}`);
}

export type LogSetsResult =
  | {
      status: "logged";
      exerciseName: string;
      setsInserted: number;
      best: { measure: "reps" | "duration"; value: number; isNewBest: boolean };
    }
  | { status: "not_found" }
  | { status: "ambiguous"; candidates: Exercise[] };

// reps と durationSec は排他。種目の measure に合う方だけを渡す（呼び出し側の責務）。
export async function logSets(input: {
  exercise: string;
  weightKg: number | null;
  reps?: number;
  durationSec?: number;
  sets?: number;
  performedOn?: string;
}): Promise<LogSetsResult> {
  return request<LogSetsResult>("/sets", { method: "POST", body: JSON.stringify(input) });
}

export type UpdateSetResult = { status: "updated" } | { status: "not_found" };

// Presence of the `weightKg` key (not its value) tells the server whether to change the
// weight: omit it to leave the set's weight untouched, pass `weightKg: null` to switch it
// to a bodyweight set. Build `input` conditionally at call sites — never spread a value that
// might be `undefined` in place of omitting the key.
export async function updateSet(
  id: number,
  input: { weightKg?: number | null; reps?: number; durationSec?: number },
): Promise<UpdateSetResult> {
  const body: { weightKg?: number | null; reps?: number; durationSec?: number } = {};
  if ("weightKg" in input) body.weightKg = input.weightKg;
  if (input.reps !== undefined) body.reps = input.reps;
  if (input.durationSec !== undefined) body.durationSec = input.durationSec;
  return request<UpdateSetResult>(`/sets/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export async function deleteSet(id: number): Promise<{ status: "deleted" | "not_found" }> {
  const res = await fetch(`/api/sets/${id}`, { method: "DELETE" });
  if (res.status === 204) return { status: "deleted" };
  return { status: "not_found" };
}

// Omit performedOn for today; pass a YYYY-MM-DD to list that day's sets instead (FUJ-774).
export async function getDay(performedOn?: string): Promise<WorkoutDay> {
  const qs = performedOn ? `?date=${encodeURIComponent(performedOn)}` : "";
  return request<WorkoutDay>(`/sets/today${qs}`);
}

export async function getRecentWorkouts(days = 30, limit = 1000): Promise<{ days: WorkoutDay[] }> {
  return request<{ days: WorkoutDay[] }>(`/workouts/recent?days=${days}&limit=${limit}`);
}
