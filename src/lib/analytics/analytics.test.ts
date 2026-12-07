import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { RatingCode } from "@/config/rating-scale";
import { FEATURE_NAMES, featuresAfter, trainingRows } from "./features";
import { choosePrediction, type MlCall } from "./predict";
import {
  direction,
  isPlateau,
  linearFit,
  toPoints,
  trendPrediction,
  type SessionPoint,
} from "./trend";

/** A series of weekly sessions, 20 ratings each, from % correct values. */
function series(pcts: number[], stage = 1, start = "2026-10-05T01:00:00Z"): SessionPoint[] {
  const t0 = new Date(start).getTime();
  return toPoints(
    pcts.map((pct, i) => {
      const correct = Math.round((pct / 100) * 20);
      return {
        sessionId: `s${i + 1}`,
        startedAt: new Date(t0 + i * 7 * 864e5).toISOString(),
        trials: Array.from({ length: 20 }, (_, t) => ({
          stage,
          rating: (t < correct ? "correct" : "distortion") as RatingCode,
        })),
      };
    }),
  );
}

describe("linearFit", () => {
  it("fits a straight line exactly", () => {
    const f = linearFit([10, 20, 30, 40]);
    expect(f.slope).toBeCloseTo(10);
    expect(f.intercept).toBeCloseTo(0);
    expect(f.r2).toBeCloseTo(1);
  });

  it("gives slope 0 and r2 1 for a flat series", () => {
    expect(linearFit([50, 50, 50])).toEqual({ slope: 0, intercept: 50, r2: 1 });
  });
});

describe("direction", () => {
  it("reads the slope as improving, steady or declining", () => {
    expect(direction(5)).toBe("improving");
    expect(direction(1.5)).toBe("steady");
    expect(direction(-1.5)).toBe("steady");
    expect(direction(-4)).toBe("declining");
  });
});

describe("isPlateau (N = 3, threshold 5)", () => {
  it("flags no gain above the threshold over the last 3 sessions", () => {
    expect(isPlateau([30, 50, 60, 62, 64])).toBe(true); // 60 -> 64
    expect(isPlateau([60, 64, 65])).toBe(true); // +5 is not above 5
    expect(isPlateau([60, 64, 66])).toBe(false); // +6
    expect(isPlateau([70, 60, 55])).toBe(true); // declining is not improving
  });

  it("needs N sessions, and does not flag a child at ceiling", () => {
    expect(isPlateau([50, 50])).toBe(false);
    expect(isPlateau([95, 90, 95])).toBe(false);
    expect(isPlateau([95, 85, 95])).toBe(true);
  });
});

describe("trendPrediction", () => {
  it("needs 3 sessions", () => {
    expect(trendPrediction([40, 50])).toBeNull();
    expect(trendPrediction([40, 55, 70])).toMatchObject({
      method: "trend",
      sessions: 3,
      slope: 15,
      direction: "improving",
      predictedNext: 85,
      plateau: false,
    });
  });

  it("clamps the next value to 0..100", () => {
    expect(trendPrediction([60, 80, 100])!.predictedNext).toBe(100);
    expect(trendPrediction([40, 20, 0])!.predictedNext).toBe(0);
  });

  it("rates confidence by sessions and fit", () => {
    expect(trendPrediction([10, 20, 30])!.confidence).toBe("low");
    expect(trendPrediction([10, 20, 30, 40, 50, 60])!.confidence).toBe("high");
    expect(trendPrediction([50, 20, 70, 10, 60, 30])!.confidence).toBe("low");
  });
});

describe("toPoints", () => {
  it("orders by start time, numbers from 1, skips sessions with no ratings, splits by stage", () => {
    const points = toPoints([
      {
        sessionId: "b",
        startedAt: "2026-11-02T00:00:00Z",
        trials: [
          { stage: 1, rating: "correct" },
          { stage: 2, rating: "omission" },
        ],
      },
      { sessionId: "empty", startedAt: "2026-11-03T00:00:00Z", trials: [] },
      {
        sessionId: "a",
        startedAt: "2026-11-01T00:00:00Z",
        trials: [{ stage: 1, rating: "correct" }],
      },
    ]);
    expect(points.map((p) => [p.sessionId, p.number])).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(points[1]).toMatchObject({ percentCorrect: 50, topStage: 2 });
    expect(points[1].byStage).toEqual([
      { stage: 1, trials: 1, percentCorrect: 100 },
      { stage: 2, trials: 1, percentCorrect: 0 },
    ]);
  });
});

describe("features", () => {
  it("builds the PRD features from sessions so far, numbers only", () => {
    const pts = series([20, 40, 60, 80]);
    const f = featuresAfter(pts, 3);
    expect(f).toEqual({
      current_stage: 1,
      sessions_so_far: 3,
      sessions_per_week: 1,
      last_percent_correct: 60,
      recent_pct_correct: 40,
      recent_pct_distortion: 60,
      recent_pct_compensatory: 0,
      recent_pct_substitution: 0,
      recent_pct_omission: 0,
    });
    expect(Object.keys(f)).toEqual([...FEATURE_NAMES]);
    expect(Object.values(f).every((v) => typeof v === "number")).toBe(true);
  });

  it("has no frequency for a single session", () => {
    expect(featuresAfter(series([50]), 1).sessions_per_week).toBe(0);
  });

  it("pairs each point with the next session's % correct", () => {
    const rows = trainingRows([series([20, 40, 60]), series([50])]);
    expect(rows.map((r) => [r.features.sessions_so_far, r.target])).toEqual([
      [1, 40],
      [2, 60],
    ]);
  });

  it("matches the Python service's feature list", () => {
    const py = readFileSync(
      join(__dirname, "..", "..", "..", "services", "analytics", "app", "model.py"),
      "utf8",
    );
    const block = py.match(/FEATURE_NAMES[^=]*=\s*\(([\s\S]*?)\)/)![1];
    const names = [...block.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(names).toEqual([...FEATURE_NAMES]);
  });
});

describe("choosePrediction", () => {
  const plateau = series([30, 40, 50, 60, 65, 65, 60, 65]);
  const others = Array.from({ length: 6 }, (_, i) =>
    series([20 + i, 30 + i, 40 + i, 50 + i, 55 + i, 60 + i, 70 + i, 75 + i]),
  );
  const okMl: MlCall = vi.fn(async () => ({
    ok: true as const,
    predictedNext: 66,
    confidence: "moderate" as const,
    trainingRows: 49,
  }));

  it("returns null under 3 sessions", async () => {
    expect(await choosePrediction(series([40, 50]), [], okMl)).toBeNull();
  });

  it("uses the trend method when the child has too few sessions", async () => {
    const ml = vi.fn(okMl);
    const p = await choosePrediction(series([40, 55, 70]), [series([40, 55, 70]), ...others], ml);
    expect(p).toMatchObject({ method: "trend", fallbackReason: "child_has_too_few_sessions" });
    expect(ml).not.toHaveBeenCalled();
  });

  it("uses the trend method when there are too few training rows", async () => {
    const p = await choosePrediction(plateau, [plateau], okMl);
    expect(p).toMatchObject({ method: "trend", fallbackReason: "too_few_training_rows" });
  });

  it("uses ML when there is enough data, keeping the trend slope and plateau rule", async () => {
    const ml = vi.fn(okMl);
    const p = await choosePrediction(plateau, [plateau, ...others], ml);
    expect(p).toMatchObject({
      method: "ml",
      predictedNext: 66,
      confidence: "moderate",
      plateau: true,
      fallbackReason: null,
    });
    const [rows, query] = vi.mocked(ml).mock.calls[0];
    expect(rows.length).toBe(49);
    expect(query.sessions_so_far).toBe(8);
  });

  it("falls back to the trend method when the service fails", async () => {
    const p = await choosePrediction(plateau, [plateau, ...others], async () => ({
      ok: false,
      reason: "unreachable",
    }));
    expect(p).toMatchObject({ method: "trend", fallbackReason: "unreachable", plateau: true });
  });
});
