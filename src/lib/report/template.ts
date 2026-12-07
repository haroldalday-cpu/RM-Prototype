import { RATING_SCALE, countsAsCorrect, type RatingCode } from "@/config/rating-scale";
import { stageName } from "@/config/stages";

/**
 * Session report (F7). Two parts:
 * - the template part, built here from session facts with no AI;
 * - the summary part, a short narrative a language model writes from an
 *   anonymised subset of the same facts (see summaryInput).
 * Everything in this file is pure so it can be tested without a database.
 */

export const DRAFT_LABEL = "AI-generated draft, review before approving";

export type StageChange = { from: number; to: number };

export type StageFacts = {
  stage: number;
  name: string;
  trials: number;
  correct: number;
  percentCorrect: number | null;
  /** Count per rating code, every code present (zero when unused). */
  ratings: Record<RatingCode, number>;
};

export type ReportFacts = {
  /** Session date in Manila time, YYYY-MM-DD. */
  date: string;
  aliasCode: string;
  sound: { ipa: string; label: string };
  stages: StageFacts[];
  totalTrials: number;
  totalCorrect: number;
  percentCorrect: number | null;
  stageChanges: StageChange[];
  remarks: string | null;
};

const pct = (correct: number, total: number) =>
  total ? Math.round((correct / total) * 100) : null;

export function dateInManila(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function emptyRatings(): Record<RatingCode, number> {
  return Object.fromEntries(RATING_SCALE.map((r) => [r.code, 0])) as Record<RatingCode, number>;
}

/** Reads stage changes from stage_advanced event payloads, ignoring malformed ones. */
export function stageChangesFromEvents(payloads: unknown[]): StageChange[] {
  return payloads.flatMap((p) => {
    if (!p || typeof p !== "object") return [];
    const { from, to } = p as { from?: unknown; to?: unknown };
    return Number.isInteger(from) && Number.isInteger(to)
      ? [{ from: from as number, to: to as number }]
      : [];
  });
}

export function buildFacts(input: {
  sessionDate: string;
  aliasCode: string;
  sound: { ipa: string; label: string };
  trials: { stage: number; rating: RatingCode }[];
  stageChanges: StageChange[];
  remarks: string | null;
}): ReportFacts {
  const stageNumbers = [...new Set(input.trials.map((t) => t.stage))].sort((a, b) => a - b);
  const stages = stageNumbers.map((stage): StageFacts => {
    const atStage = input.trials.filter((t) => t.stage === stage);
    const ratings = emptyRatings();
    for (const t of atStage) ratings[t.rating] += 1;
    const correct = atStage.filter((t) => countsAsCorrect(t.rating)).length;
    return {
      stage,
      name: stageName(stage),
      trials: atStage.length,
      correct,
      percentCorrect: pct(correct, atStage.length),
      ratings,
    };
  });
  const totalCorrect = stages.reduce((n, s) => n + s.correct, 0);
  return {
    date: dateInManila(input.sessionDate),
    aliasCode: input.aliasCode,
    sound: input.sound,
    stages,
    totalTrials: input.trials.length,
    totalCorrect,
    percentCorrect: pct(totalCorrect, input.trials.length),
    stageChanges: input.stageChanges,
    remarks: input.remarks?.trim() || null,
  };
}

const shortLabel = (code: RatingCode) =>
  RATING_SCALE.find((r) => r.code === code)!.label.replace(/\s*\(.*\)$/, "");

function ratingLine(ratings: Record<RatingCode, number>): string {
  const used = RATING_SCALE.filter((r) => ratings[r.code] > 0);
  return used.length ? used.map((r) => `${shortLabel(r.code)} ${ratings[r.code]}`).join(", ") : "";
}

const pctText = (p: number | null) => (p === null ? "no trials" : `${p}%`);

function stageLine(s: StageFacts): string {
  return `Stage ${s.stage}, ${s.name}: ${s.trials} trials, ${s.correct} correct (${pctText(s.percentCorrect)})`;
}

function changesText(changes: StageChange[]): string {
  return changes.length
    ? changes.map((c) => `advanced from stage ${c.from} to stage ${c.to} by the SLP`).join("; ")
    : "none";
}

/** The template part: facts only, no AI. Shown to the SLP and kept in draft_text. */
export function renderTemplate(f: ReportFacts): string {
  const lines = [
    "SESSION REPORT",
    "",
    `Date: ${f.date}`,
    `Child: ${f.aliasCode}`,
    `Target sound: /${f.sound.ipa}/ (${f.sound.label})`,
    `Stages practised: ${f.stages.length ? f.stages.map((s) => `${s.stage}. ${s.name}`).join("; ") : "none"}`,
    `Trials: ${f.totalTrials}`,
    `Overall: ${f.totalCorrect} of ${f.totalTrials} correct (${pctText(f.percentCorrect)})`,
    "",
    "Ratings by stage",
  ];
  if (!f.stages.length) lines.push("No trials were rated.");
  for (const s of f.stages) {
    lines.push(stageLine(s));
    lines.push(`  ${ratingLine(s.ratings)}`);
  }
  lines.push("", `Stage changes: ${changesText(f.stageChanges)}`);
  lines.push(`SLP remarks: ${f.remarks ?? "none"}`);
  return lines.join("\n");
}

/** Escapes a string for use inside a RegExp. */
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The only facts sent to the language model (PRD F7, section 9). No alias
 * code, no date, no child notes. Remarks are the one free-text field allowed;
 * the alias code is scrubbed from them in case the SLP typed it there.
 */
export type SummaryInput = {
  sound: { ipa: string; label: string };
  stages: StageFacts[];
  totalTrials: number;
  totalCorrect: number;
  percentCorrect: number | null;
  stageChanges: StageChange[];
  remarks: string | null;
};

export const MAX_REMARKS_SENT = 1000;

export function summaryInput(f: ReportFacts): SummaryInput {
  const remarks = f.remarks
    ? f.remarks
        .replace(new RegExp(escapeRe(f.aliasCode), "gi"), "the child")
        .slice(0, MAX_REMARKS_SENT)
    : null;
  return {
    sound: { ...f.sound },
    stages: f.stages.map((s) => ({ ...s, ratings: { ...s.ratings } })),
    totalTrials: f.totalTrials,
    totalCorrect: f.totalCorrect,
    percentCorrect: f.percentCorrect,
    stageChanges: f.stageChanges.map((c) => ({ ...c })),
    remarks,
  };
}

export const SUMMARY_SYSTEM_PROMPT = [
  "You write the summary paragraph of a speech-language therapy session report for a child who practised articulation of one target speech sound.",
  "A licensed speech-language pathologist (SLP) will read, edit and approve your text before it is used.",
  "Write 3 to 5 sentences of plain English prose describing what was practised in this session and how the child performed, using only the facts provided.",
  "Do not make diagnoses or name any disorder.",
  "Do not make clinical recommendations: do not suggest next steps, goals, stage changes, home practice, referrals or frequency of therapy, and do not predict progress.",
  "Do not add facts, numbers or interpretations that are not in the input.",
  'Refer to the client only as "the child".',
  "Return only the paragraph: no title, headings, lists or markdown.",
].join("\n");

/** The user message: the anonymised facts as plain text. */
export function summaryPrompt(input: SummaryInput): string {
  const lines = [
    `Target sound: /${input.sound.ipa}/ (${input.sound.label})`,
    `Total trials: ${input.totalTrials}; correct: ${input.totalCorrect} (${pctText(input.percentCorrect)})`,
    "Stages practised:",
  ];
  if (!input.stages.length) lines.push("- none (no trials were rated)");
  for (const s of input.stages) {
    lines.push(`- ${stageLine(s)}. Ratings: ${ratingLine(s.ratings) || "none"}`);
  }
  lines.push(`Stage changes during the session: ${changesText(input.stageChanges)}`);
  lines.push(`SLP remarks: ${input.remarks ?? "none"}`);
  return `Session facts:\n${lines.join("\n")}\n\nWrite the summary paragraph.`;
}

export const SUMMARY_HEADING = "Summary";

/** What the draft says when no language model summary is available. */
export const SUMMARY_MISSING =
  "[No summary was generated. Write a 3 to 5 sentence summary here before approving.]";

/** The full draft: template part, then the summary part. */
export function composeDraft(facts: ReportFacts, summary: string | null): string {
  return `${renderTemplate(facts)}\n\n${SUMMARY_HEADING}\n${summary?.trim() || SUMMARY_MISSING}\n`;
}

/** Counts sentences roughly, for a soft check on the model's output length. */
export function countSentences(text: string): number {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => /[a-z]/i.test(s)).length;
}
