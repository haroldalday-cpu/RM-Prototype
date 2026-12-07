import "server-only";
import type { RatingCode } from "@/config/rating-scale";
import { choosePrediction } from "@/lib/analytics/predict";
import { mlPredict } from "@/lib/analytics/service";
import { toPoints, type SessionHistory, type SessionPoint } from "@/lib/analytics/trend";
import { createClient } from "@/lib/supabase/server";

/**
 * Progress data for the dashboard (F8). Reads through the SLP's session, so
 * RLS limits everything, including the ML training rows, to their own
 * children.
 */

export type PredictionRow = {
  id: string;
  child_id: string;
  target_sound_id: string;
  generated_at: string;
  method: "trend" | "ml";
  trend_slope: number | null;
  predicted_next: number | null;
  plateau_flag: boolean;
  confidence: string | null;
  seen_by_slp_at: string | null;
  last_session_id: string | null;
  sessions_used: number | null;
  fallback_reason: string | null;
};

const PREDICTION_COLUMNS =
  "id, child_id, target_sound_id, generated_at, method, trend_slope, predicted_next, plateau_flag, confidence, seen_by_slp_at, last_session_id, sessions_used, fallback_reason";

type Supabase = Awaited<ReturnType<typeof createClient>>;

type EndedSession = {
  id: string;
  child_id: string;
  target_sound_id: string;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
};

const PAGE = 1000;

async function allTrials(supabase: Supabase, sessionIds: string[]) {
  const out: { session_id: string; stage: number; rating: RatingCode }[] = [];
  // Chunk the id list and page through results: PostgREST caps rows per request.
  for (let i = 0; i < sessionIds.length; i += 200) {
    const ids = sessionIds.slice(i, i + 200);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("trial")
        .select("session_id, stage, rating")
        .in("session_id", ids)
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`Could not load trials: ${error.message}`);
      out.push(...(data as typeof out));
      if (data.length < PAGE) break;
    }
  }
  return out;
}

export type Series = {
  childId: string;
  soundId: string;
  points: SessionPoint[];
  /** The latest ended session in the series, with its end time. */
  lastSession: { id: string; endedAt: string } | null;
};

/** Every child and sound series of ended sessions, for the signed-in SLP (optionally one child). */
export async function loadSeries(opts: { childId?: string } = {}): Promise<Series[]> {
  const supabase = await createClient();
  const sessions: EndedSession[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase
      .from("session")
      .select("id, child_id, target_sound_id, started_at, ended_at, created_at")
      .eq("status", "ended")
      .order("id")
      .range(from, from + PAGE - 1);
    if (opts.childId) q = q.eq("child_id", opts.childId);
    const { data, error } = await q;
    if (error) throw new Error(`Could not load sessions: ${error.message}`);
    sessions.push(...(data as EndedSession[]));
    if (data.length < PAGE) break;
  }
  const trials = await allTrials(
    supabase,
    sessions.map((s) => s.id),
  );
  const bySession = new Map<string, SessionHistory["trials"]>();
  for (const t of trials) {
    const list = bySession.get(t.session_id) ?? [];
    list.push({ stage: t.stage, rating: t.rating });
    bySession.set(t.session_id, list);
  }

  const groups = new Map<string, EndedSession[]>();
  for (const s of sessions) {
    const key = `${s.child_id}|${s.target_sound_id}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

  return [...groups.values()].map((group) => {
    const points = toPoints(
      group.map((s) => ({
        sessionId: s.id,
        startedAt: s.started_at ?? s.created_at,
        trials: bySession.get(s.id) ?? [],
      })),
    );
    const last = points.length
      ? group.find((s) => s.id === points[points.length - 1].sessionId)!
      : null;
    return {
      childId: group[0].child_id,
      soundId: group[0].target_sound_id,
      points,
      lastSession: last ? { id: last.id, endedAt: last.ended_at ?? last.created_at } : null,
    };
  });
}

export async function latestPredictions(childId: string): Promise<PredictionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("prediction")
    .select(PREDICTION_COLUMNS)
    .eq("child_id", childId)
    .order("generated_at", { ascending: false });
  if (error) throw new Error(`Could not load predictions: ${error.message}`);
  const latest = new Map<string, PredictionRow>();
  for (const p of data as PredictionRow[]) {
    if (!latest.has(p.target_sound_id)) latest.set(p.target_sound_id, p);
  }
  return [...latest.values()];
}

/** True when the series has a session newer than the prediction. */
export function isStale(series: Series, prediction: PredictionRow | undefined): boolean {
  if (!series.lastSession) return false;
  return !prediction || prediction.last_session_id !== series.lastSession.id;
}

/**
 * Makes and stores a prediction for one child and sound from all ended
 * sessions so far. Does nothing when there are too few sessions or the
 * latest session already has a prediction.
 */
export async function updatePrediction(
  childId: string,
  soundId: string,
): Promise<"created" | "existing" | "too_few_sessions"> {
  const all = await loadSeries();
  const target = all.find((s) => s.childId === childId && s.soundId === soundId);
  if (!target?.lastSession) return "too_few_sessions";

  const draft = await choosePrediction(
    target.points,
    all.map((s) => s.points),
    (rows, query, minRows) => mlPredict(rows, query, minRows),
  );
  if (!draft) return "too_few_sessions";

  const supabase = await createClient();
  const { error } = await supabase.from("prediction").insert({
    child_id: childId,
    target_sound_id: soundId,
    method: draft.method,
    trend_slope: draft.trendSlope,
    predicted_next: draft.predictedNext,
    plateau_flag: draft.plateau,
    confidence: draft.confidence,
    last_session_id: target.lastSession.id,
    sessions_used: target.points.length,
    training_rows: draft.trainingRows,
    fallback_reason: draft.fallbackReason,
  });
  if (error) {
    if (error.code === "23505") return "existing";
    throw new Error(`Could not save the prediction: ${error.message}`);
  }
  return "created";
}
