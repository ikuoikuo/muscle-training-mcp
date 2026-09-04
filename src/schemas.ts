import { z } from "zod";

// Shared between the MCP tool boundary (src/mcp/tools.ts) and the /api/* HTTP boundary
// (src/api/sets.ts, src/api/exercises.ts) so validation can't drift between the two — see
// the PR #3 review: reps:[] / sets:0 / reps:-5 / weight_kg=abc must be rejected at both.

export const exerciseNameSchema = z.string().min(1);

export const repsSchema = z.union([
  z.number().int().min(1),
  z.array(z.number().int().min(1)).min(1),
]);

// Seconds held/performed, for measure: "duration" exercises (docs/design.md §5.2). Same shape as
// repsSchema (array = per-set values) since `sets` expands a single value the same way for both.
export const durationSecSchema = z.union([
  z.number().int().min(1),
  z.array(z.number().int().min(1)).min(1),
]);

export const setsCountSchema = z.number().int().min(1).optional();

// Magnitude constraint for a weight in kg, reused with different optional/nullable wrapping
// depending on the boundary. weight_kg is stored as NULL for bodyweight sets, never 0
// (docs/design.md §5.1) — omitting or passing null must both mean "bodyweight". Negative values
// are an assist weight on a bodyweight exercise (docs/design.md §5.1) — allowed here at the
// schema level, restricted to equipment === "bodyweight" in the domain layer (logSets/updateSet).
export const weightKgSchema = z.number().min(-200);
export const nullableWeightKgSchema = weightKgSchema.nullable().optional();

// The regex alone accepts impossible days (2026-02-30, 2026-11-31) which would then be stored
// verbatim in performed_on and sort into the history as a day that never existed. The round-trip
// through Date rejects those: Date.parse returns NaN for an out-of-range month/day, and a
// day that overflows its month (2026-02-30) comes back as a different ISO date (2026-03-02).
export const performedOnSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "performedOn must be in YYYY-MM-DD format")
  .refine((v) => {
    const ms = Date.parse(`${v}T00:00:00Z`);
    return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(v);
  }, "performedOn must be a real calendar date")
  .optional();

// reps / durationSec are exclusive: which one is required depends on the exercise's measure
// ("reps" | "duration"), resolved only after the exercise lookup — so this schema just enforces
// "exactly one of the two is present" and leaves the measure match itself to the domain layer
// (logSets returns status: "measure_mismatch" when the wrong one is given).
export const logSetsBodySchema = z
  .object({
    exercise: exerciseNameSchema,
    weightKg: nullableWeightKgSchema,
    reps: repsSchema.optional(),
    durationSec: durationSecSchema.optional(),
    sets: setsCountSchema,
    performedOn: performedOnSchema,
  })
  .refine((v) => (v.reps !== undefined) !== (v.durationSec !== undefined), {
    message: "exactly one of reps or durationSec is required",
  });

// PATCH /api/sets/:id body (src/api/sets.ts). Same "omit vs null" weightKg distinction as
// update_set on the MCP boundary (docs/design.md §6) — the handler must check
// `"weightKg" in parsed.data` rather than `body.weightKg ?? null`. reps/durationSec follow the
// "presence, not value" convention too (omit = unchanged) but are mutually exclusive when both
// are given — a single set is either measured in reps or in duration, never both.
export const updateSetBodySchema = z
  .object({
    weightKg: nullableWeightKgSchema,
    reps: z.number().int().min(1).optional(),
    durationSec: z.number().int().min(1).optional(),
    performedOn: performedOnSchema,
    exercise: exerciseNameSchema.optional(),
  })
  .refine((v) => v.reps === undefined || v.durationSec === undefined, {
    message: "reps and durationSec cannot both be set",
  });

// Parses a query-string integer, rejecting non-numeric input (including "abc" -> NaN) instead
// of silently letting NaN reach a SQL query. Absent params stay absent.
function queryInt(min: number, max: number) {
  return z.preprocess(
    (val) => (val === undefined ? undefined : Number(val)),
    z.number().int().min(min).max(max).optional(),
  );
}

export const exerciseHistoryLimitSchema = queryInt(1, 500);
export const recentWorkoutsDaysSchema = queryInt(1, 90);
export const recentWorkoutsLimitSchema = queryInt(1, 1000);

// weight_kg on GET /api/exercises/history: a number filters to that weight, "bodyweight"
// filters to weight_kg IS NULL, omitted returns every record. See docs/design.md §6.
export const weightKgQueryParamSchema = z.preprocess(
  (val) => (val === undefined || val === "bodyweight" ? val : Number(val)),
  z.union([z.literal("bodyweight"), weightKgSchema]).optional(),
);
