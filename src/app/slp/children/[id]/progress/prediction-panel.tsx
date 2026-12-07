"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ANALYTICS, DECISION_SUPPORT_LABEL } from "@/config/analytics";
import { DIRECTION_LABEL, direction } from "@/lib/analytics/trend";
import { markPredictionSeen, refreshPrediction } from "./actions";

export type PredictionView = {
  id: string;
  generated_at: string;
  method: "trend" | "ml";
  trend_slope: number | null;
  predicted_next: number | null;
  plateau_flag: boolean;
  confidence: string | null;
  seen_by_slp_at: string | null;
  sessions_used: number | null;
  fallback_reason: string | null;
};

export const METHOD_LABEL = {
  trend: "Trend (linear regression)",
  ml: "ML (random forest)",
} as const;

const FALLBACK_TEXT: Record<string, string> = {
  child_has_too_few_sessions: `ML needs at least ${ANALYTICS.mlMinChildSessions} sessions for this sound`,
  too_few_training_rows: `ML needs at least ${ANALYTICS.mlMinTrainingRows} training rows`,
  not_configured: "the ML service is not configured",
  not_enough_data: "the ML service has too little data",
  unreachable: "the ML service could not be reached",
};

/** The latest prediction for one sound (F8). Decision support only: nothing here changes a stage. */
export function PredictionPanel({
  childId,
  soundId,
  sessions,
  prediction,
  stale,
  refreshAction = refreshPrediction,
  seenAction = markPredictionSeen,
}: {
  childId: string;
  soundId: string;
  sessions: number;
  prediction: PredictionView | null;
  stale: boolean;
  refreshAction?: (childId: string, soundId: string) => Promise<unknown>;
  seenAction?: (id: string) => Promise<void>;
}) {
  const router = useRouter();
  const [updating, setUpdating] = useState(false);
  const asked = useRef(false);
  const enough = sessions >= ANALYTICS.minSessionsForTrend;

  // A session newer than the prediction: make a new one, once per view.
  useEffect(() => {
    if (!stale || !enough || asked.current) return;
    asked.current = true;
    void (async () => {
      setUpdating(true);
      try {
        await refreshAction(childId, soundId);
        router.refresh();
      } finally {
        setUpdating(false);
      }
    })();
  }, [stale, enough, childId, soundId, refreshAction, router]);

  // First time the SLP sees this prediction.
  useEffect(() => {
    if (prediction && !prediction.seen_by_slp_at) void seenAction(prediction.id);
  }, [prediction, seenAction]);

  if (!enough) {
    return (
      <p className="text-sm text-zinc-700" data-testid="trend-not-yet">
        A trend is shown from {ANALYTICS.minSessionsForTrend} sessions. Sessions so far: {sessions}.
      </p>
    );
  }
  if (!prediction) {
    return (
      <p className="text-sm text-zinc-700" role="status">
        {updating ? "Working out the trend…" : "No prediction yet."}
      </p>
    );
  }

  const dir = direction(prediction.trend_slope ?? 0);
  const slope = prediction.trend_slope ?? 0;

  return (
    <div
      className="flex max-w-xl flex-col gap-3 rounded-md border border-zinc-300 bg-white p-4"
      data-testid="prediction"
    >
      <p className="text-sm font-semibold text-zinc-900">{DECISION_SUPPORT_LABEL}</p>
      {prediction.plateau_flag ? (
        <p
          data-testid="plateau-flag"
          className="flex items-start gap-2 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-950"
        >
          <span aria-hidden="true">⚠</span>
          <span>
            <strong>Possible plateau.</strong> % correct rose by no more than{" "}
            {ANALYTICS.plateauThreshold} points over the last {ANALYTICS.plateauWindow} sessions.
          </span>
        </p>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-zinc-700">Trend</dt>
        <dd className="text-zinc-900" data-testid="trend-direction">
          {DIRECTION_LABEL[dir]} ({slope > 0 ? "+" : ""}
          {slope} points per session)
        </dd>
        <dt className="text-zinc-700">Next session</dt>
        <dd className="text-zinc-900">about {prediction.predicted_next}% correct</dd>
        <dt className="text-zinc-700">Method</dt>
        <dd className="text-zinc-900" data-testid="prediction-method">
          {METHOD_LABEL[prediction.method]}
        </dd>
        <dt className="text-zinc-700">Confidence</dt>
        <dd className="text-zinc-900">{prediction.confidence ?? "—"}</dd>
        <dt className="text-zinc-700">Based on</dt>
        <dd className="text-zinc-900">
          {prediction.sessions_used ?? "?"} sessions ·{" "}
          {new Date(prediction.generated_at).toLocaleDateString("en-PH", { dateStyle: "medium" })}
        </dd>
      </dl>
      {prediction.method === "trend" && prediction.fallback_reason ? (
        <p className="text-xs text-zinc-600">
          Trend method used because{" "}
          {FALLBACK_TEXT[prediction.fallback_reason] ?? "the ML service did not answer"}.
        </p>
      ) : null}
      {stale ? (
        <p className="text-xs text-zinc-600" role="status">
          {updating ? "Updating with the latest session…" : "A newer session is not included yet."}
        </p>
      ) : null}
      <p className="text-xs text-zinc-600">
        Settings to confirm with the SLP consultant: plateau over {ANALYTICS.plateauWindow}{" "}
        sessions, threshold {ANALYTICS.plateauThreshold} points.
      </p>
    </div>
  );
}
