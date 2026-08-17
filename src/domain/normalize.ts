export function normalizeExerciseName(input: string): string {
  return input
    .replace(/[！-～]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
    )
    .replace(/　/g, " ")
    .toLowerCase()
    .replace(/\s+/g, "");
}
