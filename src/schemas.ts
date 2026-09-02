import { z } from "zod";

// Shared between the MCP tool boundary (src/mcp/tools.ts) and the /api/* HTTP boundary
// (src/api/sets.ts, src/api/exercises.ts) so validation can't drift between the two — see
// the PR #3 review: reps:[] / sets:0 / reps:-5 / weight_kg=abc must be rejected at both.

export const exerciseNameSchema = z.string().min(1);

export const repsSchema = z.union([
  z.number().int().min(1),
  z.array(z.number().int().min(1)).min(1),
]);

export const setsCountSchema = z.number().int().min(1).optional();

// Seconds held/covered, for exercises whose measure is "duration" (docs/design.md §5.2). Same
// scalar-or-array shape as repsSchema: an array is one entry per set. Capped at 24h so a
// millisecond value passed by mistake can't land in the DB as a plausible-looking duration.
export const durationSecSchema = z.union([
  z.number().int().min(1).max(86400),
  z.array(z.number().int().min(1).max(86400)).min(1),
]);

// Exactly one of reps / duration_sec must be given: which one is right depends on the resolved
// exercise's measure, and that check happens in the domain layer — but "both" or "neither" is
// wrong for every exercise, so it's rejected at the boundary. Shared so the MCP (snake_case)
// and HTTP (camelCase) schemas can't drift.
export const REPS_OR_DURATION_MESSAGE =
  "exactly one of reps or duration_sec is required";
export function hasExactlyOneOfRepsOrDuration(
  reps: unknown,
  durationSec: unknown,
): boolean {
  return (reps === undefined) !== (durationSec === undefined);
}

// Magnitude constraint for a weight in kg, reused with different optional/nullable wrapping
// depending on the boundary. weight_kg is stored as NULL for bodyweight sets, never 0
// (docs/design.md §5.1) — omitting or passing null must both mean "bodyweight".
//
// A NEGATIVE value is the assist weight of an assisted machine (-20 = 20kg of assistance,
// docs/design.md §5.1) so that assist -20 / bodyweight NULL / added +10 sit on one axis. The
// domain layer restricts negatives to equipment === "bodyweight" exercises; here only the
// magnitude is bounded.
export const weightKgSchema = z.number().min(-200);
export const nullableWeightKgSchema = weightKgSchema.nullable().optional();

export const performedOnSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "performedOn must be in YYYY-MM-DD format")
  .optional();

export const logSetsBodySchema = z
  .object({
    exercise: exerciseNameSchema,
    weightKg: nullableWeightKgSchema,
    reps: repsSchema.optional(),
    durationSec: durationSecSchema.optional(),
    sets: setsCountSchema,
    performedOn: performedOnSchema,
  })
  .refine((v) => hasExactlyOneOfRepsOrDuration(v.reps, v.durationSec), {
    message: REPS_OR_DURATION_MESSAGE,
  });

// PATCH /api/sets/:id body (src/api/sets.ts). Same "omit vs null" weightKg distinction as
// update_set on the MCP boundary (docs/design.md §6) — the handler must check
// `"weightKg" in parsed.data` rather than `body.weightKg ?? null`.
export const updateSetBodySchema = z.object({
  weightKg: nullableWeightKgSchema,
  reps: z.number().int().min(1).optional(),
  durationSec: z.number().int().min(1).max(86400).optional(),
  performedOn: performedOnSchema,
  exercise: exerciseNameSchema.optional(),
});

// Parses a query-string integer, rejecting non-numeric input (including "abc" -> NaN) instead
// of silently letting NaN reach a SQL query. Absent params stay absent.
function queryInt(min: number, max: number) {
  return z.preprocess(
    (val) => (val === undefined ? undefined : Number(val)),
    z.number().int().min(min).max(max).optional(),
  );
}

export const exerciseHistoryLimitSchema = queryInt(1, 100);
export const recentWorkoutsDaysSchema = queryInt(1, 90);
export const recentWorkoutsLimitSchema = queryInt(1, 200);

// weight_kg on GET /api/exercises/history: a number filters to that weight (including a
// negative assist weight such as -20), "bodyweight" filters to weight_kg IS NULL, omitted
// returns every record. See docs/design.md §6.
export const weightKgQueryParamSchema = z.preprocess(
  (val) => (val === undefined || val === "bodyweight" ? val : Number(val)),
  z.union([z.literal("bodyweight"), weightKgSchema]).optional(),
);
