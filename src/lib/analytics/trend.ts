import { ANALYTICS } from "@/config/analytics";
import { RATING_CODES, countsAsCorrect, type RatingCode } from "@/config/rating-scale";

/**
 * Progress analytics (PRD F8), the trend method. Pure functions over a
 * child's ended sessions for one target sound, so they can be unit tested.
 */

export type SessionTrial = { stage: number; rating: RatingCode };

export type SessionHistory = { sessionId: string; startedAt: string; trials: SessionTrial[] };

export type StagePercent = { stage: number; trials: number; percentCorrect: number };

export type SessionPoint = {
  sessionId: string;
  /** 1-based session number for this child and sound. */
  number: number;
  startedAt: string;
  trials: number;
  percentCorrect: number;
  /** Highest stage practised in the session. */
  topStage: number;
  byStage: StagePercent[];
  ratingCounts: Record<RatingCode, number>;
};

const percent = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Sessions with at least one rating, oldest first, numbered from 1. */
export function toPoints(history: SessionHistory[]): SessionPoint[] {
  return history
    .filter((s) => s.trials.length > 0)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((s, i) => {
      const ratingCounts = Object.fromEntries(RATING_CODES.map((c) => [c, 0])) as Record<
        RatingCode,
        number
      >;
      for (const t of s.trials) ratingCounts[t.rating] += 1;
      const stages = [...new Set(s.trials.map((t) => t.stage))].sort((a, b) => a - b);
      const correct = s.trials.filter((t) => countsAsCorrect(t.rating)).length;
      return {
        sessionId: s.sessionId,
        number: i + 1,
        startedAt: s.startedAt,
        trials: s.trials.length,
        percentCorrect: round1(percent(correct, s.trials.length)),
        topStage: stages[stages.length - 1],
        byStage: stages.map((stage) => {
          const at = s.trials.filter((t) => t.stage === stage);
          return {
            stage,
            trials: at.length,
            percentCorrect: round1(
              percent(at.filter((t) => countsAsCorrect(t.rating)).length, at.length),
            ),
          };
        }),
        ratingCounts,
      };
    });
}

export type LinearFit = { slope: number; intercept: number; r2: number };

/** Least squares line of y over x = 1, 2, 3, ... */
export function linearFit(ys: number[]): LinearFit {
  const n = ys.length;
  if (n < 2) throw new Error("A line needs at least 2 points");
  const xs = ys.map((_, i) => i + 1);
  const mx = (n + 1) / 2;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  // A flat series is fitted perfectly by a flat line.
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2 };
}

export type Direction = "improving" | "steady" | "declining";

export const DIRECTION_LABEL: Record<Direction, string> = {
  improving: "Improving",
  steady: "Steady",
  declining: "Declining",
};

export function direction(slope: number, steady: number = ANALYTICS.steadySlope): Direction {
  if (slope > steady) return "improving";
  if (slope < -steady) return "declining";
  return "steady";
}

/**
 * Plateau: over the last N sessions, % correct rose by no more than the
 * threshold (latest minus first of the window). Not flagged when every
 * session in the window is at or above the ceiling.
 */
export function isPlateau(
  percents: number[],
  opts: { window?: number; threshold?: number; ceiling?: number } = {},
): boolean {
  const window = opts.window ?? ANALYTICS.plateauWindow;
  const threshold = opts.threshold ?? ANALYTICS.plateauThreshold;
  const ceiling = opts.ceiling ?? ANALYTICS.ceilingPercent;
  if (percents.length < window || window < 2) return false;
  const recent = percents.slice(-window);
  if (recent.every((p) => p >= ceiling)) return false;
  return recent[recent.length - 1] - recent[0] <= threshold;
}

export type Confidence = "low" | "moderate" | "high";

export type TrendResult = {
  method: "trend";
  sessions: number;
  slope: number;
  direction: Direction;
  /** Line extended to the next session, clamped to 0 to 100. */
  predictedNext: number;
  plateau: boolean;
  confidence: Confidence;
};

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/** The trend method. Null until there are enough sessions. */
export function trendPrediction(
  percents: number[],
  minSessions: number = ANALYTICS.minSessionsForTrend,
): TrendResult | null {
  if (percents.length < Math.max(minSessions, 2)) return null;
  const fit = linearFit(percents);
  const n = percents.length;
  const confidence: Confidence =
    n >= 6 && fit.r2 >= 0.5 ? "high" : n >= 4 && fit.r2 >= 0.25 ? "moderate" : "low";
  return {
    method: "trend",
    sessions: n,
    slope: round1(fit.slope),
    direction: direction(fit.slope),
    predictedNext: round1(clamp(fit.intercept + fit.slope * (n + 1))),
    plateau: isPlateau(percents),
    confidence,
  };
}
