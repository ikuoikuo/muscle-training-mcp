export type Exercise = {
  id: number;
  name: string;
  aliases: string[];
  bodyPart: string;
  equipment: string;
  measure: "reps" | "duration";
  isCustom: boolean;
};

export type SessionUser = { id: number; email: string };

export type TodayEntry = {
  id: number;
  exerciseId: number;
  exerciseName: string | null;
  equipment: string | null;
  weightKg: number | null;
  reps: number;
  durationSec: number | null;
  setIndex: number;
};

export type WorkoutDay = {
  performedOn: string;
  entries: TodayEntry[];
};

export type HistoryEntry = {
  id: number;
  performedOn: string;
  weightKg: number | null;
  reps: number;
  durationSec: number | null;
  setIndex: number;
};

export type LastValue = {
  weightKg: number | null;
  reps: number;
  durationSec: number | null;
  performedOn: string;
} | null;
