import { ANALYTICS } from "@/config/analytics";
import { RATING_CODES } from "@/config/rating-scale";
import type { SessionPoint } from "./trend";

/**
 * Features for the ML method (PRD F8): current stage, sessions so far,
 * session frequency, and recent % of each rating type. Numbers only: no
 * child, session or SLP identifiers ever reach the analytics service.
 * The Python service (services/analytics) uses the same names in this order.
 */
export const FEATURE_NAMES = [
  "current_stage",
  "sessions_so_far",
  "sessions_per_week",
  "last_percent_correct",
  ...RATING_CODES.map((c) => `recent_pct_${c}` as const),
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];
export type FeatureRow = Record<FeatureName, number>;
export type TrainingRow = { features: FeatureRow; target: number };

const DAY_MS = 24 * 60 * 60 * 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Features after the first `count` sessions of one child and sound (oldest first). */
export function featuresAfter(points: SessionPoint[], count: number): FeatureRow {
  if (count < 1 || count > points.length) throw new Error("count out of range");
  const seen = points.slice(0, count);
  const last = seen[seen.length - 1];

  const days =
    (new Date(last.startedAt).getTime() - new Date(seen[0].startedAt).getTime()) / DAY_MS;
  // Sessions per week over the span so far; a single session (or one day) has no frequency yet.
  const perWeek = count > 1 && days >= 1 ? ((count - 1) / days) * 7 : 0;

  const recent = seen.slice(-ANALYTICS.recentSessions);
  const total = recent.reduce((n, p) => n + p.trials, 0);
  const mix = Object.fromEntries(
    RATING_CODES.map((c) => [
      `recent_pct_${c}`,
      total ? round2((recent.reduce((n, p) => n + p.ratingCounts[c], 0) / total) * 100) : 0,
    ]),
  );

  return {
    current_stage: last.topStage,
    sessions_so_far: count,
    sessions_per_week: round2(perWeek),
    last_percent_correct: last.percentCorrect,
    ...mix,
  } as FeatureRow;
}

/** Every (sessions so far -> next session's % correct) pair in each series. */
export function trainingRows(series: SessionPoint[][]): TrainingRow[] {
  return series.flatMap((points) =>
    points.slice(1).map((next, i) => ({
      features: featuresAfter(points, i + 1),
      target: next.percentCorrect,
    })),
  );
}
