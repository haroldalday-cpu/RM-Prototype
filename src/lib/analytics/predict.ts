import { ANALYTICS } from "@/config/analytics";
import { featuresAfter, trainingRows, type FeatureRow, type TrainingRow } from "./features";
import { trendPrediction, type Confidence, type Direction, type SessionPoint } from "./trend";

/**
 * Chooses the method for one child and sound (PRD F8): ML when the child has
 * enough sessions and the model has enough training rows, otherwise the
 * trend method. Pure apart from the injected ML call, so it can be tested.
 */

export type PredictionDraft = {
  method: "trend" | "ml";
  trendSlope: number;
  direction: Direction;
  predictedNext: number;
  plateau: boolean;
  confidence: Confidence;
  /** Why ML was not used, when it was not. For the evaluation log. */
  fallbackReason: string | null;
  trainingRows: number;
};

export type MlCall = (
  rows: TrainingRow[],
  query: FeatureRow,
  minRows: number,
) => Promise<
  | { ok: true; predictedNext: number; confidence: Confidence; trainingRows: number }
  | { ok: false; reason: string }
>;

export async function choosePrediction(
  target: SessionPoint[],
  allSeries: SessionPoint[][],
  ml: MlCall,
): Promise<PredictionDraft | null> {
  const trend = trendPrediction(target.map((p) => p.percentCorrect));
  if (!trend) return null;

  const base: PredictionDraft = {
    method: "trend",
    trendSlope: trend.slope,
    direction: trend.direction,
    predictedNext: trend.predictedNext,
    // The plateau flag is the same rule whichever method predicts the next value.
    plateau: trend.plateau,
    confidence: trend.confidence,
    fallbackReason: null,
    trainingRows: 0,
  };

  if (target.length < ANALYTICS.mlMinChildSessions) {
    return { ...base, fallbackReason: "child_has_too_few_sessions" };
  }
  const rows = trainingRows(allSeries);
  if (rows.length < ANALYTICS.mlMinTrainingRows) {
    return { ...base, fallbackReason: "too_few_training_rows", trainingRows: rows.length };
  }
  const result = await ml(rows, featuresAfter(target, target.length), ANALYTICS.mlMinTrainingRows);
  if (!result.ok) return { ...base, fallbackReason: result.reason, trainingRows: rows.length };
  return {
    ...base,
    method: "ml",
    predictedNext: result.predictedNext,
    confidence: result.confidence,
    trainingRows: result.trainingRows,
  };
}
