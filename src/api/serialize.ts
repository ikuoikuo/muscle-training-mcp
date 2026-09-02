import type { Db } from "../db/client";
import { getExercisesByIds, type ExerciseRecord } from "../domain/exercises";

export function serializeExercise(e: ExerciseRecord) {
  return {
    id: e.id,
    name: e.name,
    aliases: e.aliases,
    bodyPart: e.bodyPart,
    equipment: e.equipment,
    measure: e.measure,
    isCustom: e.userId !== null,
  };
}

type WorkoutEntry = {
  id: number;
  exerciseId: number;
  weightKg: number | null;
  reps: number;
  durationSec: number | null;
  setIndex: number;
};
type WorkoutDay = { performedOn: string; entries: WorkoutEntry[] };

export async function attachExerciseNames(db: Db, days: WorkoutDay[]) {
  const ids = Array.from(new Set(days.flatMap((d) => d.entries.map((e) => e.exerciseId))));
  const exerciseList = await getExercisesByIds(db, ids);
  const byId = new Map(exerciseList.map((e) => [e.id, e]));
  return days.map((d) => ({
    performedOn: d.performedOn,
    entries: d.entries.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      exerciseName: byId.get(e.exerciseId)?.name ?? null,
      // 編集シートの重量ステッパーの刻みを器具で決めるため (FUJ-763)
      equipment: byId.get(e.exerciseId)?.equipment ?? null,
      weightKg: e.weightKg,
      reps: e.reps,
      durationSec: e.durationSec,
      setIndex: e.setIndex,
    })),
  }));
}
