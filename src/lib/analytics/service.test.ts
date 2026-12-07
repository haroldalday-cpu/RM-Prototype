// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { FeatureRow } from "./features";

vi.mock("server-only", () => ({}));
const { analyticsServiceUrl, mlPredict } = await import("./service");

const query: FeatureRow = {
  current_stage: 2,
  sessions_so_far: 8,
  sessions_per_week: 1,
  last_percent_correct: 65,
  recent_pct_correct: 63,
  recent_pct_distortion: 37,
  recent_pct_compensatory: 0,
  recent_pct_substitution: 0,
  recent_pct_omission: 0,
};
const rows = [{ features: query, target: 70 }];

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("analyticsServiceUrl", () => {
  it("trims and drops trailing slashes", () => {
    expect(analyticsServiceUrl({ ANALYTICS_SERVICE_URL: " http://x:8000/ " })).toBe(
      "http://x:8000",
    );
    expect(analyticsServiceUrl({})).toBeNull();
  });
});

describe("mlPredict", () => {
  it("posts numbers only and reads the prediction", async () => {
    const fetchImpl = reply(200, {
      model: "random_forest",
      predicted_next: 66.04,
      confidence: "moderate",
      training_rows: 49,
    });
    const r = await mlPredict(rows, query, 30, { url: "http://svc", fetchImpl });
    expect(r).toEqual({ ok: true, predictedNext: 66, confidence: "moderate", trainingRows: 49 });
    const [url, init] = vi.mocked(fetchImpl).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://svc/predict");
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({ rows, query, min_rows: 30 });
    expect(init.body).not.toMatch(/C-\d|alias|child_id|session_id/);
  });

  it("falls back on every kind of failure", async () => {
    expect(await mlPredict(rows, query, 30, { url: null })).toEqual({
      ok: false,
      reason: "not_configured",
    });
    expect(
      await mlPredict(rows, query, 30, { url: "http://svc", fetchImpl: reply(422, {}) }),
    ).toEqual({ ok: false, reason: "not_enough_data" });
    expect(
      await mlPredict(rows, query, 30, { url: "http://svc", fetchImpl: reply(500, {}) }),
    ).toEqual({ ok: false, reason: "service_error_500" });
    expect(
      await mlPredict(rows, query, 30, {
        url: "http://svc",
        fetchImpl: reply(200, { predicted_next: 140, confidence: "high" }),
      }),
    ).toEqual({ ok: false, reason: "bad_response" });
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await mlPredict(rows, query, 30, { url: "http://svc", fetchImpl: down })).toEqual({
      ok: false,
      reason: "unreachable",
    });
  });
});
