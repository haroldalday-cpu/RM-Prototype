"use server";

import { refresh } from "next/cache";
import { getCurrentSlp } from "@/lib/auth/dal";
import { updatePrediction } from "@/lib/progress";
import { createClient } from "@/lib/supabase/server";

/** Makes a prediction if the child has a session newer than the last one (F8). */
export async function refreshPrediction(childId: string, soundId: string) {
  await getCurrentSlp();
  const result = await updatePrediction(childId, soundId);
  if (result === "created") refresh();
  return result;
}

/** After a session ends: update the prediction for its child and sound. */
export async function refreshPredictionForSession(sessionId: string) {
  await getCurrentSlp();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("session")
    .select("child_id, target_sound_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (error || !data) return "too_few_sessions" as const;
  return updatePrediction(data.child_id as string, data.target_sound_id as string);
}

/**
 * Stamps when the SLP first saw a prediction and logs prediction_viewed
 * (F8, section 11). Later views change nothing.
 */
export async function markPredictionSeen(predictionId: string): Promise<void> {
  await getCurrentSlp();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("prediction")
    .update({ seen_by_slp_at: new Date().toISOString() })
    .eq("id", predictionId)
    .is("seen_by_slp_at", null)
    .select("id, method, plateau_flag");
  if (error || !data?.length) return;
  const { error: logError } = await supabase.from("event_log").insert({
    type: "prediction_viewed",
    payload: {
      prediction_id: predictionId,
      method: data[0].method,
      plateau_flag: data[0].plateau_flag,
    },
  });
  if (logError) console.warn(`event_log prediction_viewed not saved: ${logError.message}`);
}
