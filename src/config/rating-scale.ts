/**
 * Rating scale for a child's production, chosen by the SLP (PRD section 7).
 * Placeholder until the team's SLP consultant confirms it.
 *
 * The database enforces the same codes (check constraint on trial.rating).
 * If you change the codes here, add a migration that updates that constraint;
 * tests/db/schema.test.ts fails until both match.
 */
export const RATING_SCALE = [
  { code: "correct", label: "Correct", countsAsCorrect: true },
  { code: "distortion", label: "Distortion", countsAsCorrect: false },
  {
    code: "compensatory",
    label: "Compensatory (e.g. glottal stop, pharyngeal fricative)",
    countsAsCorrect: false,
  },
  { code: "substitution", label: "Substitution", countsAsCorrect: false },
  { code: "omission", label: "Omission", countsAsCorrect: false },
] as const;

export type RatingCode = (typeof RATING_SCALE)[number]["code"];

export const RATING_CODES: readonly RatingCode[] = RATING_SCALE.map((r) => r.code);

export function countsAsCorrect(code: RatingCode): boolean {
  return RATING_SCALE.some((r) => r.code === code && r.countsAsCorrect);
}
