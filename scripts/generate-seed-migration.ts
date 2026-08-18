/// <reference types="node" />
import { writeFileSync } from "node:fs";
import { exercisePresets, type ExercisePreset } from "../src/seed/exercises";

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function toInsertStatement(preset: ExercisePreset): string {
  const aliasesJson = JSON.stringify(preset.aliases);
  return `INSERT INTO \`exercises\` (\`user_id\`, \`name\`, \`aliases\`, \`body_part\`, \`equipment\`) VALUES (NULL, ${sqlString(preset.name)}, ${sqlString(aliasesJson)}, ${sqlString(preset.bodyPart)}, ${sqlString(preset.equipment)});`;
}

const args = process.argv.slice(2);
function flag(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
}

// Defaults preserve the original behaviour (full preset list -> migrations/0001_seed_exercise_presets.sql)
// so `npm run db:seed:generate` with no args is unchanged. Pass --equipment/--out to emit an
// incremental migration for a subset of presets (e.g. the bodyweight additions in 0002) without
// touching an already-applied migration file.
const equipmentFilter = flag("equipment");
const outArg = flag("out") ?? "../migrations/0001_seed_exercise_presets.sql";

const presets = equipmentFilter
  ? exercisePresets.filter((p) => p.equipment === equipmentFilter)
  : exercisePresets;

const statements = presets.map(toInsertStatement);

const outPath = new URL(outArg, import.meta.url);
writeFileSync(outPath, statements.join("\n") + "\n");
console.log(`Wrote ${statements.length} INSERT statements to ${outPath}`);
