import "server-only";
import type { FeatureRow, TrainingRow } from "./features";
import type { Confidence } from "./trend";

/**
 * Client for the Python analytics service (services/analytics). Sends feature
 * rows only (numbers, no identifiers). Any failure returns a reason, and the
 * caller falls back to the trend method.
 */
export type MlResult =
  | { ok: true; predictedNext: number; confidence: Confidence; trainingRows: number }
  | { ok: false; reason: string };

export function analyticsServiceUrl(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const url = env.ANALYTICS_SERVICE_URL?.trim();
  return url ? url.replace(/\/+$/, "") : null;
}

type Fetch = typeof fetch;

export async function mlPredict(
  rows: TrainingRow[],
  query: FeatureRow,
  minRows: number,
  opts: { url?: string | null; fetchImpl?: Fetch; timeoutMs?: number } = {},
): Promise<MlResult> {
  const url = opts.url === undefined ? analyticsServiceUrl() : opts.url;
  if (!url) return { ok: false, reason: "not_configured" };
  const doFetch = opts.fetchImpl ?? fetch;
  try {
    const res = await doFetch(`${url}/predict`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rows, query, min_rows: minRows }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      cache: "no-store",
    });
    if (res.status === 422) return { ok: false, reason: "not_enough_data" };
    if (!res.ok) return { ok: false, reason: `service_error_${res.status}` };
    const body = (await res.json()) as {
      predicted_next?: unknown;
      confidence?: unknown;
      training_rows?: unknown;
    };
    const p = Number(body.predicted_next);
    const c = body.confidence;
    if (
      !Number.isFinite(p) ||
      p < 0 ||
      p > 100 ||
      !["low", "moderate", "high"].includes(c as string)
    ) {
      return { ok: false, reason: "bad_response" };
    }
    return {
      ok: true,
      predictedNext: Math.round(p * 10) / 10,
      confidence: c as Confidence,
      trainingRows: Number(body.training_rows) || rows.length,
    };
  } catch {
    return { ok: false, reason: "unreachable" };
  }
}
