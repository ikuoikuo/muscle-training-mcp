/// <reference types="node" />
import { writeFileSync } from "node:fs";
import { exercisePresets, type ExercisePreset } from "../src/seed/exercises";

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function toInsertStatement(preset: ExercisePreset): string {
  const aliasesJson = JSON.stringify(preset.aliases);
  const measure = preset.measure ?? "reps";
  return `INSERT INTO \`exercises\` (\`user_id\`, \`name\`, \`aliases\`, \`body_part\`, \`equipment\`, \`measure\`) VALUES (NULL, ${sqlString(preset.name)}, ${sqlString(aliasesJson)}, ${sqlString(preset.bodyPart)}, ${sqlString(preset.equipment)}, ${sqlString(measure)});`;
}

const args = process.argv.slice(2);
function flag(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
}

// Defaults preserve the original behaviour (full preset list -> migrations/0001_seed_exercise_presets.sql)
// so `npm run db:seed:generate` with no args is unchanged. Pass --equipment/--measure/--out to emit
// an incremental migration for a subset of presets (e.g. the bodyweight additions in 0002, or the
// duration-measured additions in 0004) without touching an already-applied migration file.
const equipmentFilter = flag("equipment");
const measureFilter = flag("measure");
const outArg = flag("out") ?? "../migrations/0001_seed_exercise_presets.sql";

const presets = exercisePresets.filter(
  (p) =>
    (equipmentFilter === undefined || p.equipment === equipmentFilter) &&
    (measureFilter === undefined || (p.measure ?? "reps") === measureFilter),
);

const statements = presets.map(toInsertStatement);

const outPath = new URL(outArg, import.meta.url);
writeFileSync(outPath, statements.join("\n") + "\n");
console.log(`Wrote ${statements.length} INSERT statements to ${outPath}`);
