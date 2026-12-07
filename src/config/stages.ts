/**
 * Practice stages (PRD F3). Stage criteria are to be confirmed by the SLP
 * consultant (PRD section 12); these are the PRD defaults.
 */
export const STAGES = [
  { stage: 1, name: "Isolated sound", short: "Sound" },
  { stage: 2, name: "Syllables (CV and VC)", short: "Syllables" },
  { stage: 3, name: "Words (initial, medial, final)", short: "Words" },
  { stage: 4, name: "Phrases and sentences", short: "Phrases" },
] as const;

export type Stage = (typeof STAGES)[number]["stage"];

export const WORD_POSITIONS = ["initial", "medial", "final"] as const;
export type WordPosition = (typeof WORD_POSITIONS)[number];

export function isStage(n: number): n is Stage {
  return STAGES.some((s) => s.stage === n);
}

export function stageName(stage: number): string {
  return STAGES.find((s) => s.stage === stage)?.name ?? `Stage ${stage}`;
}

/** Stage 3 items need a position; stage 4 may have one; stages 1 and 2 never do. */
export function positionRule(stage: number): "required" | "optional" | "none" {
  return stage === 3 ? "required" : stage === 4 ? "optional" : "none";
}

/** Pictures are shown from stage 3 (words) up. */
export function stageHasPicture(stage: number): boolean {
  return stage >= 3;
}
