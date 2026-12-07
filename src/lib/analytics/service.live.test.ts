// @vitest-environment node
/**
 * Round trip to the real Python service with rows built by the app's own
 * feature code. Opt-in: start the service, then
 *   ANALYTICS_LIVE=1 ANALYTICS_SERVICE_URL=http://127.0.0.1:8000 npx vitest run service.live
 */
import { describe, expect, it, vi } from "vitest";
import type { RatingCode } from "@/config/rating-scale";
import { featuresAfter, trainingRows } from "./features";
import { toPoints } from "./trend";

vi.mock("server-only", () => ({}));
const { mlPredict } = await import("./service");

const live = process.env.ANALYTICS_LIVE === "1";

function series(pcts: number[]) {
  return toPoints(
    pcts.map((pct, i) => ({
      sessionId: `s${i}`,
      startedAt: new Date(Date.UTC(2026, 9, 1 + i * 7)).toISOString(),
      trials: Array.from({ length: 20 }, (_, t) => ({
        stage: 1 + Math.floor(i / 4),
        rating: (t < Math.round(pct / 5) ? "correct" : "substitution") as RatingCode,
      })),
    })),
  );
}

describe.skipIf(!live)("analytics service (live)", () => {
  it("accepts the app's feature rows and returns a prediction in range", async () => {
    const all = Array.from({ length: 7 }, (_, k) =>
      series([20, 30, 35, 45, 50, 60, 70, 75].map((p) => Math.min(100, p + k * 3))),
    );
    const target = all[0];
    const rows = trainingRows(all);
    const r = await mlPredict(rows, featuresAfter(target, target.length), 30);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.predictedNext).toBeGreaterThanOrEqual(0);
      expect(r.predictedNext).toBeLessThanOrEqual(100);
      expect(r.trainingRows).toBe(rows.length);
    }
  });
});
