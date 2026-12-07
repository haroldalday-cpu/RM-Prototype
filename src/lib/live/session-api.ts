"use client";

import type { RatingCode } from "@/config/rating-scale";
import { createClient } from "@/lib/supabase/client";

/**
 * Writes the SLP device makes during a live session. Runs in the browser with
 * the SLP's session, so Row Level Security applies to every call. Each write
 * also logs its evaluation event (PRD section 11).
 */
export type SessionApi = {
  start(): Promise<void>;
  setCurrent(p: { itemId: string; stage: number }): Promise<void>;
  rate(t: { id: string; itemId: string; stage: number; rating: RatingCode }): Promise<void>;
  advanceStage(p: { from: number; to: number; slpId: string }): Promise<void>;
  saveRemarks(text: string): Promise<void>;
  end(): Promise<void>;
};

export function createSessionApi(ids: {
  sessionId: string;
  childId: string;
  soundId: string;
}): SessionApi {
  const supabase = createClient();
  const { sessionId, childId, soundId } = ids;

  const check = (error: { message: string } | null, what: string) => {
    if (error) throw new Error(`${what}: ${error.message}`);
  };

  // The evaluation log should not block therapy: a failed log write is reported, not thrown.
  const log = async (type: string, payload: Record<string, unknown> = {}) => {
    const { error } = await supabase
      .from("event_log")
      .insert({ session_id: sessionId, type, payload });
    if (error) console.warn(`event_log ${type} not saved: ${error.message}`);
  };

  return {
    async start() {
      const { error } = await supabase
        .from("session")
        .update({ status: "live" })
        .eq("id", sessionId);
      check(error, "Could not start the session");
      await log("session_started", { target_sound_id: soundId });
    },

    async setCurrent({ itemId, stage }) {
      const { error } = await supabase
        .from("session")
        .update({ current_item_id: itemId, current_stage: stage })
        .eq("id", sessionId);
      check(error, "Could not save the current item");
    },

    async rate({ id, itemId, stage, rating }) {
      const { error } = await supabase
        .from("trial")
        .insert({ id, session_id: sessionId, content_item_id: itemId, stage, rating });
      check(error, "Could not save the rating");
      await log("trial_rated", { trial_id: id, content_item_id: itemId, stage, rating });
    },

    async advanceStage({ from, to, slpId }) {
      const { error } = await supabase.from("stage_progress").upsert(
        {
          child_id: childId,
          target_sound_id: soundId,
          current_stage: to,
          advanced_by: slpId,
          advanced_at: new Date().toISOString(),
        },
        { onConflict: "child_id,target_sound_id" },
      );
      check(error, "Could not advance the stage");
      const { error: sErr } = await supabase
        .from("session")
        .update({ current_stage: to })
        .eq("id", sessionId);
      check(sErr, "Could not save the session stage");
      await log("stage_advanced", { from, to, target_sound_id: soundId });
    },

    async saveRemarks(text) {
      const { error } = await supabase
        .from("session")
        .update({ remarks: text.trim() || null })
        .eq("id", sessionId);
      check(error, "Could not save the remarks");
    },

    async end() {
      const { error } = await supabase
        .from("session")
        .update({ status: "ended" })
        .eq("id", sessionId);
      check(error, "Could not end the session");
      await log("session_ended");
    },
  };
}
