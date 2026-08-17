/// <reference types="node" />
import { writeFileSync } from "node:fs";
import { exercisePresets } from "../src/seed/exercises";

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

const statements = exercisePresets.map((preset) => {
  const aliasesJson = JSON.stringify(preset.aliases);
  return `INSERT INTO \`exercises\` (\`user_id\`, \`name\`, \`aliases\`, \`body_part\`, \`equipment\`) VALUES (NULL, ${sqlString(preset.name)}, ${sqlString(aliasesJson)}, ${sqlString(preset.bodyPart)}, ${sqlString(preset.equipment)});`;
});

const outPath = new URL(
  "../migrations/0001_seed_exercise_presets.sql",
  import.meta.url,
);
writeFileSync(outPath, statements.join("\n") + "\n");
console.log(`Wrote ${statements.length} INSERT statements to ${outPath}`);
