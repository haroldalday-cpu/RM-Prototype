import { RATING_CODES, countsAsCorrect, type RatingCode } from "@/config/rating-scale";
import { toPoints, type SessionPoint } from "@/lib/analytics/trend";
import { dateInManila } from "@/lib/report/template";
import { toCsv, type Cell } from "./csv";

/**
 * The anonymised research export (PRD F9 and section 11). Pure: takes rows
 * already read under the SLP's RLS and returns CSV files plus the numbers
 * for the evaluation summary.
 *
 * Anonymisation:
 * - Every id (child, session, trial, prediction, clip, reviewer) is replaced
 *   by a random ID made fresh for each export, so two exports cannot be
 *   linked to each other or to the database.
 * - Alias codes, child notes, session remarks and report text are never
 *   read. Reports are described by edit time and how many words changed.
 * - Dates become day numbers counted from the child's first session; times
 *   become seconds from the start of the session.
 */

// ---------------------------------------------------------------------------
// Input rows
// ---------------------------------------------------------------------------

export type RawChild = { id: string; age_years: number; repair_date: string | null };
export type RawSession = {
  id: string;
  child_id: string;
  target_sound_id: string;
  status: "setup" | "live" | "ended";
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
};
export type RawTrial = {
  id: string;
  session_id: string;
  content_item_id: string;
  stage: number;
  rating: RatingCode;
  rated_at: string;
};
export type RawItem = {
  id: string;
  target_sound_id: string;
  stage: number;
  text: string;
  word_position: string | null;
  clip_id: string | null;
};
export type RawSound = { id: string; ipa: string };
export type RawPrediction = {
  id: string;
  child_id: string;
  target_sound_id: string;
  generated_at: string;
  method: "trend" | "ml";
  trend_slope: number | string | null;
  predicted_next: number | string | null;
  plateau_flag: boolean;
  confidence: string | null;
  seen_by_slp_at: string | null;
  last_session_id: string | null;
  sessions_used: number | null;
  training_rows: number | null;
  fallback_reason: string | null;
};
export type RawReport = {
  id: string;
  session_id: string;
  draft_text: string;
  final_text: string | null;
  status: "draft" | "approved";
  draft_generated_at: string;
  approved_at: string | null;
  edit_seconds: number | null;
};
export type RawEvent = {
  id: number;
  session_id: string | null;
  type: string;
  payload: Record<string, unknown> | null;
  at: string;
};
export type RawClip = {
  id: string;
  ssml: string;
  audio_path: string;
  tongue_view_key: string;
};
export type RawClipReview = {
  id: string;
  clip_id: string;
  reviewer_id: string | null;
  decision: "approved" | "rejected";
  note: string | null;
  reviewed_at: string;
};

export type ResearchSource = {
  children: RawChild[];
  sessions: RawSession[];
  trials: RawTrial[];
  items: RawItem[];
  sounds: RawSound[];
  predictions: RawPrediction[];
  reports: RawReport[];
  events: RawEvent[];
  clips: RawClip[];
  clipReviews: RawClipReview[];
};

// ---------------------------------------------------------------------------
// Random IDs
// ---------------------------------------------------------------------------

export type RandomBytes = (n: number) => Uint8Array;

export const cryptoRandom: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Maps real ids to random IDs such as `P-3f9a01c2`, the same within one export. */
export function pseudonymizer(prefix: string, random: RandomBytes) {
  const map = new Map<string, string>();
  const used = new Set<string>();
  return (id: string | null | undefined): string | null => {
    if (!id) return null;
    let code = map.get(id);
    if (!code) {
      do {
        code = `${prefix}-${[...random(4)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
      } while (used.has(code));
      used.add(code);
      map.set(id, code);
    }
    return code;
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: number | string | null): number | null =>
  v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);

/** Calendar days between two instants, by the clinic's date (Asia/Manila). */
function dayNumber(from: string, to: string): number {
  return Math.round((Date.parse(dateInManila(to)) - Date.parse(dateInManila(from))) / DAY_MS);
}

const seconds = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 1000);

const sessionStart = (s: RawSession) => s.started_at ?? s.created_at;

function wholeMonthsBetween(fromDate: string, toIso: string): number {
  const a = new Date(`${fromDate}T00:00:00Z`);
  const b = new Date(`${dateInManila(toIso)}T00:00:00Z`);
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  if (b.getUTCDate() < a.getUTCDate()) months -= 1;
  return months;
}

const MAX_WORDS = 3000;
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);

/** Word-level edit distance (insertions, deletions and replacements of whole words). */
export function wordsChanged(before: string, after: string): number {
  const a = words(before);
  const b = words(after);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** The words a clip speaks, from its SSML. */
export function ssmlText(ssml: string): string {
  return ssml
    .replace(/<[^>]*>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
const maybe = (n: number | null, round = round2) => (n === null ? null : round(n));

// ---------------------------------------------------------------------------
// Files and their data dictionary
// ---------------------------------------------------------------------------

type Columns = Record<string, string>;

const ratingCountColumns = Object.fromEntries(
  RATING_CODES.map((c) => [`n_${c}`, `Trials rated ${c}.`]),
) as Record<`n_${RatingCode}`, string>;

export const FILES = {
  "participants.csv": {
    about: "One row per child. No alias code, notes or dates.",
    columns: {
      participant_id: "Random ID for the child, new in every export.",
      age_years: "Age in years, as recorded in the child's profile.",
      months_repair_to_first_session:
        "Whole months from the palate repair to the first session (blank if no repair date or no session).",
      sessions_ended: "Ended sessions.",
    },
  },
  "sessions.csv": {
    about: "One row per session. Remarks are not exported.",
    columns: {
      session_id: "Random ID for the session.",
      participant_id: "The child (participants.csv).",
      target_sound: "Target sound in IPA.",
      session_number:
        "Order of the session for this child and sound, counting ended sessions with ratings (blank otherwise). Same numbering as the progress chart.",
      status: "setup, live or ended.",
      day: "Days since the child's first session (Philippine dates).",
      duration_minutes: "Minutes from start to end (blank if not ended).",
      trials: "Ratings given.",
      correct: "Ratings that count as correct.",
      percent_correct: "Overall % correct, all stages (the value predictions forecast).",
      stages: "Stages practised, separated by semicolons.",
      top_stage: "Highest stage practised.",
      ...ratingCountColumns,
    },
  },
  "trials.csv": {
    about: "One row per rating.",
    columns: {
      trial_id: "Random ID for the rating.",
      session_id: "The session (sessions.csv).",
      participant_id: "The child.",
      target_sound: "Target sound in IPA.",
      trial_number: "Order within the session.",
      stage: "Stage of the item (1 sound, 2 syllable, 3 word, 4 phrase or sentence).",
      item_text: "The practice item (content library text, not child data).",
      word_position: "initial, medial or final (stage 3 and some stage 4 items).",
      rating: "Rating code (src/config/rating-scale.ts).",
      counts_as_correct: "Whether the rating counts as correct.",
      seconds_from_session_start: "Seconds from the session start to the rating.",
    },
  },
  "predictions.csv": {
    about:
      "One row per prediction, with the next session's actual result for the mean absolute error (section 11).",
    columns: {
      prediction_id: "Random ID for the prediction.",
      participant_id: "The child.",
      target_sound: "Target sound in IPA.",
      method: "trend or ml.",
      fallback_reason: "Why the ML method was not used (blank if it was).",
      sessions_used: "Sessions the prediction was based on.",
      training_rows: "Training rows given to the ML method.",
      based_on_session_id: "The latest session the prediction used.",
      day: "Days since the child's first session when the prediction was made.",
      trend_slope: "Change in % correct per session from the linear trend.",
      predicted_next: "Predicted % correct for the next session.",
      plateau_flag: "Whether the plateau flag was raised.",
      confidence: "Confidence label shown to the SLP.",
      seen_by_slp: "Whether the SLP opened the prediction.",
      minutes_to_first_view: "Minutes from the prediction to the SLP first seeing it.",
      next_session_id:
        "The child's next session with ratings for the same sound (blank if none yet).",
      actual_next: "Actual % correct in that session.",
      abs_error: "|predicted_next - actual_next|, in percentage points.",
    },
  },
  "reports.csv": {
    about:
      "One row per session report. The report text is not exported: it contains the alias code and free text. The change is measured in words instead.",
    columns: {
      session_id: "The session (sessions.csv).",
      participant_id: "The child.",
      status: "draft or approved.",
      summary_source:
        "How the AI summary went: generated, not_configured or failed (from the event log).",
      edit_seconds: "Seconds the SLP spent with the draft open (added up over saves).",
      draft_words: "Words in the AI draft.",
      final_words: "Words in the SLP's final text.",
      words_changed: "Word-level edit distance from draft to final text.",
      percent_changed: "words_changed as a % of draft_words.",
      edited: "Whether the final text differs from the draft.",
      minutes_draft_to_approval: "Minutes from the draft being made to approval.",
    },
  },
  "events.csv": {
    about:
      "The evaluation event log (section 11): session start and end, ratings, stage advances, predictions viewed, reports generated and approved.",
    columns: {
      event_number: "Order of the event in this export.",
      event_type: "Event type.",
      participant_id: "The child, when known.",
      session_id: "The session, when there is one.",
      trial_id: "trial_rated: the rating (trials.csv).",
      prediction_id: "prediction_viewed: the prediction (predictions.csv).",
      day: "Days since the child's first session.",
      seconds_from_session_start: "Seconds from the session start.",
      stage: "trial_rated: stage.",
      rating: "trial_rated: rating code.",
      from_stage: "stage_advanced: stage before.",
      to_stage: "stage_advanced: stage after.",
      summary_source: "report_generated: generated, not_configured or failed.",
      edit_seconds: "report_approved: total edit seconds.",
      edited: "report_approved: whether the text was changed.",
    },
  },
  "clip_reviews.csv": {
    about:
      "Every mascot clip approval and rejection with its note, for the articulatory modeling evaluation (section 11). Content data, not child data.",
    columns: {
      review_id: "Random ID for the review.",
      clip_id: "Random ID for the clip.",
      reviewer_id: "Random ID for the reviewing SLP (blank for seed data).",
      clip_source: "pipeline (made by npm run clips:build) or placeholder (seed data).",
      target_sound: "Target sound in IPA, when the clip is linked to an item.",
      stage: "Stage of the linked item.",
      spoken_text: "What the clip says, from its SSML.",
      tongue_view_key: "Cutaway shown with the clip.",
      decision: "approved or rejected.",
      note: "The reviewer's note.",
      review_order: "Order of the review in this export (oldest first).",
    },
  },
} as const satisfies Record<string, { about: string; columns: Columns }>;

export type FileName = keyof typeof FILES;
type Row<F extends FileName> = Record<keyof (typeof FILES)[F]["columns"] & string, Cell>;

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export type MethodError = { method: string; predictions: number; mae: number | null };

export type EvaluationSummary = {
  participants: number;
  sessionsEnded: number;
  trials: number;
  predictions: {
    total: number;
    withActual: number;
    /** Mean absolute error in percentage points, over predictions with an actual next session. */
    mae: number | null;
    byMethod: MethodError[];
  };
  reports: {
    drafted: number;
    approved: number;
    meanEditSeconds: number | null;
    medianEditSeconds: number | null;
    percentEdited: number | null;
    meanPercentChanged: number | null;
    summarySources: Record<string, number>;
  };
  clips: { approved: number; rejected: number; rejectedWithNote: number };
  events: Record<string, number>;
};

export type ResearchExport = {
  files: { name: string; content: string }[];
  summary: EvaluationSummary;
};

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

export function buildResearchExport(
  src: ResearchSource,
  opts: { random?: RandomBytes; exportedAt?: Date } = {},
): ResearchExport {
  const random = opts.random ?? cryptoRandom;
  const exportedAt = opts.exportedAt ?? new Date();
  const participantId = pseudonymizer("P", random);
  const sessionId = pseudonymizer("S", random);
  const trialId = pseudonymizer("T", random);
  const predictionId = pseudonymizer("F", random);
  const clipId = pseudonymizer("K", random);
  const reviewerId = pseudonymizer("R", random);
  const reviewId = pseudonymizer("V", random);

  const soundIpa = new Map(src.sounds.map((s) => [s.id, s.ipa]));
  const itemById = new Map(src.items.map((i) => [i.id, i]));
  const sessionById = new Map(src.sessions.map((s) => [s.id, s]));

  const firstStart = new Map<string, string>();
  for (const s of src.sessions) {
    const at = sessionStart(s);
    const cur = firstStart.get(s.child_id);
    if (!cur || at < cur) firstStart.set(s.child_id, at);
  }
  const dayFor = (childId: string, at: string) => {
    const first = firstStart.get(childId);
    return first ? dayNumber(first, at) : null;
  };

  const trialsBySession = new Map<string, RawTrial[]>();
  for (const t of [...src.trials].sort((a, b) => a.rated_at.localeCompare(b.rated_at))) {
    trialsBySession.set(t.session_id, [...(trialsBySession.get(t.session_id) ?? []), t]);
  }

  // Ended sessions per child and sound, numbered as on the progress chart.
  const seriesByKey = new Map<string, SessionPoint[]>();
  const groups = new Map<string, RawSession[]>();
  for (const s of src.sessions.filter((s) => s.status === "ended")) {
    const key = `${s.child_id}|${s.target_sound_id}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const pointBySession = new Map<string, SessionPoint>();
  for (const [key, group] of groups) {
    const points = toPoints(
      group.map((s) => ({
        sessionId: s.id,
        startedAt: sessionStart(s),
        trials: (trialsBySession.get(s.id) ?? []).map((t) => ({
          stage: t.stage,
          rating: t.rating,
        })),
      })),
    );
    seriesByKey.set(key, points);
    for (const p of points) pointBySession.set(p.sessionId, p);
  }

  // --- participants
  const endedByChild = new Map<string, number>();
  for (const s of src.sessions) {
    if (s.status === "ended") endedByChild.set(s.child_id, (endedByChild.get(s.child_id) ?? 0) + 1);
  }
  // Rows are sorted by the random ID, so row order says nothing about the database.
  const participants: Row<"participants.csv">[] = src.children
    .map((c) => {
      const first = firstStart.get(c.id);
      return {
        participant_id: participantId(c.id),
        age_years: c.age_years,
        months_repair_to_first_session:
          c.repair_date && first ? wholeMonthsBetween(c.repair_date, first) : null,
        sessions_ended: endedByChild.get(c.id) ?? 0,
      };
    })
    .sort((a, b) => String(a.participant_id).localeCompare(String(b.participant_id)));

  // --- sessions
  const orderedSessions = [...src.sessions].sort(
    (a, b) =>
      String(participantId(a.child_id)).localeCompare(String(participantId(b.child_id))) ||
      sessionStart(a).localeCompare(sessionStart(b)),
  );
  const sessions: Row<"sessions.csv">[] = orderedSessions.map((s) => {
    const trials = trialsBySession.get(s.id) ?? [];
    const correct = trials.filter((t) => countsAsCorrect(t.rating)).length;
    const stages = [...new Set(trials.map((t) => t.stage))].sort((a, b) => a - b);
    const counts = Object.fromEntries(
      RATING_CODES.map((c) => [`n_${c}`, trials.filter((t) => t.rating === c).length]),
    );
    return {
      session_id: sessionId(s.id),
      participant_id: participantId(s.child_id),
      target_sound: soundIpa.get(s.target_sound_id) ?? null,
      session_number: pointBySession.get(s.id)?.number ?? null,
      status: s.status,
      day: dayFor(s.child_id, sessionStart(s)),
      duration_minutes:
        s.started_at && s.ended_at ? round1(seconds(s.started_at, s.ended_at) / 60) : null,
      trials: trials.length,
      correct,
      percent_correct: trials.length ? round1((correct / trials.length) * 100) : null,
      stages: stages.join(";"),
      top_stage: stages.length ? stages[stages.length - 1] : null,
      ...(counts as Record<`n_${RatingCode}`, number>),
    };
  });

  // --- trials
  const trials: Row<"trials.csv">[] = orderedSessions.flatMap((s) =>
    (trialsBySession.get(s.id) ?? []).map((t, i) => {
      const item = itemById.get(t.content_item_id);
      return {
        trial_id: trialId(t.id),
        session_id: sessionId(s.id),
        participant_id: participantId(s.child_id),
        target_sound: soundIpa.get(s.target_sound_id) ?? null,
        trial_number: i + 1,
        stage: t.stage,
        item_text: item?.text ?? null,
        word_position: item?.word_position ?? null,
        rating: t.rating,
        counts_as_correct: countsAsCorrect(t.rating),
        seconds_from_session_start: seconds(sessionStart(s), t.rated_at),
      };
    }),
  );

  // --- predictions, with the next session's actual result
  const orderedPredictions = [...src.predictions].sort(
    (a, b) =>
      String(participantId(a.child_id)).localeCompare(String(participantId(b.child_id))) ||
      a.generated_at.localeCompare(b.generated_at),
  );
  const errors: { method: string; error: number }[] = [];
  const predictions: Row<"predictions.csv">[] = orderedPredictions.map((p) => {
    const series = seriesByKey.get(`${p.child_id}|${p.target_sound_id}`) ?? [];
    const at = p.last_session_id ? series.findIndex((x) => x.sessionId === p.last_session_id) : -1;
    const next = at >= 0 ? series[at + 1] : undefined;
    const predicted = num(p.predicted_next);
    const absError =
      next && predicted !== null ? round1(Math.abs(predicted - next.percentCorrect)) : null;
    if (absError !== null) errors.push({ method: p.method, error: absError });
    return {
      prediction_id: predictionId(p.id),
      participant_id: participantId(p.child_id),
      target_sound: soundIpa.get(p.target_sound_id) ?? null,
      method: p.method,
      fallback_reason: p.fallback_reason,
      sessions_used: p.sessions_used,
      training_rows: p.training_rows,
      based_on_session_id: sessionId(p.last_session_id),
      day: dayFor(p.child_id, p.generated_at),
      trend_slope: maybe(num(p.trend_slope)),
      predicted_next: maybe(predicted, round1),
      plateau_flag: p.plateau_flag,
      confidence: p.confidence,
      seen_by_slp: p.seen_by_slp_at !== null,
      minutes_to_first_view: p.seen_by_slp_at
        ? round1(seconds(p.generated_at, p.seen_by_slp_at) / 60)
        : null,
      next_session_id: next ? sessionId(next.sessionId) : null,
      actual_next: next ? next.percentCorrect : null,
      abs_error: absError,
    };
  });

  // --- reports
  const summarySource = new Map<string, string>();
  for (const e of src.events) {
    const rid = e.payload?.report_id;
    const status = e.payload?.summary;
    if (e.type === "report_generated" && typeof rid === "string" && typeof status === "string") {
      summarySource.set(rid, status);
    }
  }
  const reportStats: { editSeconds: number | null; edited: boolean; pct: number | null }[] = [];
  const reports: Row<"reports.csv">[] = src.reports
    .filter((r) => sessionById.has(r.session_id))
    .sort((a, b) => a.draft_generated_at.localeCompare(b.draft_generated_at))
    .map((r) => {
      const s = sessionById.get(r.session_id)!;
      const draftWords = words(r.draft_text).length;
      const final = r.final_text;
      const changed = final === null ? null : wordsChanged(r.draft_text, final);
      const pct = changed !== null && draftWords ? round1((changed / draftWords) * 100) : null;
      const edited = final !== null && final.trim() !== r.draft_text.trim();
      if (r.status === "approved") {
        reportStats.push({ editSeconds: r.edit_seconds, edited, pct });
      }
      return {
        session_id: sessionId(r.session_id),
        participant_id: participantId(s.child_id),
        status: r.status,
        summary_source: summarySource.get(r.id) ?? null,
        edit_seconds: r.edit_seconds,
        draft_words: draftWords,
        final_words: final === null ? null : words(final).length,
        words_changed: changed,
        percent_changed: pct,
        edited: final === null ? null : edited,
        minutes_draft_to_approval: r.approved_at
          ? round1(seconds(r.draft_generated_at, r.approved_at) / 60)
          : null,
      };
    });

  // --- events (only whitelisted payload fields)
  const predictionChild = new Map(src.predictions.map((p) => [p.id, p.child_id]));
  const knownTrials = new Set(src.trials.map((t) => t.id));
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const bool = (v: unknown) => (typeof v === "boolean" ? v : null);
  const eventCounts: Record<string, number> = {};
  const events: Row<"events.csv">[] = [...src.events]
    .sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id)
    .map((e, i) => {
      eventCounts[e.type] = (eventCounts[e.type] ?? 0) + 1;
      const p = e.payload ?? {};
      const session = e.session_id ? sessionById.get(e.session_id) : undefined;
      const pid = e.type === "prediction_viewed" ? str(p.prediction_id) : null;
      const childId = session?.child_id ?? (pid ? predictionChild.get(pid) : undefined);
      return {
        event_number: i + 1,
        event_type: e.type,
        participant_id: participantId(childId),
        session_id: session ? sessionId(session.id) : null,
        // A rating undone during the session has an event but no trial row.
        trial_id:
          e.type === "trial_rated" && knownTrials.has(str(p.trial_id) ?? "")
            ? trialId(str(p.trial_id))
            : null,
        prediction_id: pid && predictionChild.has(pid) ? predictionId(pid) : null,
        day: childId ? dayFor(childId, e.at) : null,
        seconds_from_session_start: session ? seconds(sessionStart(session), e.at) : null,
        stage: e.type === "trial_rated" ? int(p.stage) : null,
        rating:
          e.type === "trial_rated" && RATING_CODES.includes(p.rating as RatingCode)
            ? (p.rating as string)
            : null,
        from_stage: e.type === "stage_advanced" ? int(p.from) : null,
        to_stage: e.type === "stage_advanced" ? int(p.to) : null,
        summary_source: e.type === "report_generated" ? str(p.summary) : null,
        edit_seconds: e.type === "report_approved" ? int(p.edit_seconds) : null,
        edited: e.type === "report_approved" ? bool(p.edited) : null,
      };
    });

  // --- clip reviews
  const clipById = new Map(src.clips.map((c) => [c.id, c]));
  const itemByClip = new Map(src.items.filter((i) => i.clip_id).map((i) => [i.clip_id!, i]));
  const clipCounts = { approved: 0, rejected: 0, rejectedWithNote: 0 };
  const clipReviews: Row<"clip_reviews.csv">[] = [...src.clipReviews]
    .sort((a, b) => a.reviewed_at.localeCompare(b.reviewed_at))
    .map((r, i) => {
      const clip = clipById.get(r.clip_id);
      const item = itemByClip.get(r.clip_id);
      const source = clip?.audio_path.startsWith("placeholder/") ? "placeholder" : "pipeline";
      if (source === "pipeline") {
        clipCounts[r.decision] += 1;
        if (r.decision === "rejected" && r.note?.trim()) clipCounts.rejectedWithNote += 1;
      }
      return {
        review_id: reviewId(r.id),
        clip_id: clipId(r.clip_id),
        reviewer_id: reviewerId(r.reviewer_id),
        clip_source: source,
        target_sound: item ? (soundIpa.get(item.target_sound_id) ?? null) : null,
        stage: item?.stage ?? null,
        spoken_text: clip ? ssmlText(clip.ssml) : null,
        tongue_view_key: clip?.tongue_view_key ?? null,
        decision: r.decision,
        note: r.note,
        review_order: i + 1,
      };
    });

  const byMethod = (["trend", "ml"] as const).map((method) => {
    const errs = errors.filter((e) => e.method === method).map((e) => e.error);
    return { method, predictions: errs.length, mae: maybe(mean(errs)) };
  });
  const editSeconds = reportStats.flatMap((r) => (r.editSeconds === null ? [] : [r.editSeconds]));
  const pcts = reportStats.flatMap((r) => (r.pct === null ? [] : [r.pct]));
  const sources: Record<string, number> = {};
  for (const r of reports) {
    const key = String(r.summary_source ?? "unknown");
    sources[key] = (sources[key] ?? 0) + 1;
  }

  const summary: EvaluationSummary = {
    participants: participants.length,
    sessionsEnded: src.sessions.filter((s) => s.status === "ended").length,
    trials: trials.length,
    predictions: {
      total: predictions.length,
      withActual: errors.length,
      mae: maybe(mean(errors.map((e) => e.error))),
      byMethod,
    },
    reports: {
      drafted: reports.length,
      approved: reportStats.length,
      meanEditSeconds: maybe(mean(editSeconds), round1),
      medianEditSeconds: maybe(median(editSeconds), round1),
      percentEdited: reportStats.length
        ? round1((reportStats.filter((r) => r.edited).length / reportStats.length) * 100)
        : null,
      meanPercentChanged: maybe(mean(pcts), round1),
      summarySources: sources,
    },
    clips: clipCounts,
    events: eventCounts,
  };

  const csv = <F extends FileName>(name: F, rows: Row<F>[]) => ({
    name,
    content: toCsv(Object.keys(FILES[name].columns) as (keyof Row<F> & string)[], rows),
  });

  return {
    files: [
      { name: "README.txt", content: readme(exportedAt, summary) },
      csv("participants.csv", participants),
      csv("sessions.csv", sessions),
      csv("trials.csv", trials),
      csv("predictions.csv", predictions),
      csv("reports.csv", reports),
      csv("events.csv", events),
      csv("clip_reviews.csv", clipReviews),
    ],
    summary,
  };
}

function readme(exportedAt: Date, summary: EvaluationSummary): string {
  const lines = [
    "Anonymised research export",
    "==========================",
    "",
    `Exported on ${dateInManila(exportedAt.toISOString())} (Philippine date).`,
    "",
    "For the thesis analysis (PRD F9 and section 11). Alias codes, child notes,",
    "session remarks, report text and real dates are not included. Every ID is",
    "random and made fresh for this export: IDs from two exports do not match,",
    "so download everything you need for one analysis in one export.",
    "Data covers only the signed-in SLP's own children.",
    "",
    `Participants: ${summary.participants}. Ended sessions: ${summary.sessionsEnded}. Ratings: ${summary.trials}.`,
    `Prediction mean absolute error: ${summary.predictions.mae ?? "n/a"} points over ${summary.predictions.withActual} predictions.`,
    "",
    "Files are UTF-8 CSV with a header row.",
  ];
  for (const [name, file] of Object.entries(FILES)) {
    lines.push("", name, "-".repeat(name.length), file.about, "");
    for (const [col, about] of Object.entries(file.columns)) lines.push(`  ${col}: ${about}`);
  }
  return `${lines.join("\r\n")}\r\n`;
}
