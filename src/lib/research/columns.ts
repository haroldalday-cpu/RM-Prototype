import type { ResearchSource } from "./dataset";

/**
 * What the research export reads, table by table. Never alias codes, child
 * notes or session remarks. Report text is read only to count changed words.
 * Shared by the loader and the database test.
 */
export const RESEARCH_READS: Record<keyof ResearchSource, { table: string; columns: string }> = {
  children: { table: "child", columns: "id, age_years, repair_date" },
  sessions: {
    table: "session",
    columns: "id, child_id, target_sound_id, status, started_at, ended_at, created_at",
  },
  trials: { table: "trial", columns: "id, session_id, content_item_id, stage, rating, rated_at" },
  items: {
    table: "content_item",
    columns: "id, target_sound_id, stage, text, word_position, clip_id",
  },
  sounds: { table: "target_sound", columns: "id, ipa" },
  predictions: {
    table: "prediction",
    columns:
      "id, child_id, target_sound_id, generated_at, method, trend_slope, predicted_next, plateau_flag, confidence, seen_by_slp_at, last_session_id, sessions_used, training_rows, fallback_reason",
  },
  reports: {
    table: "report",
    columns:
      "id, session_id, draft_text, final_text, status, draft_generated_at, approved_at, edit_seconds",
  },
  events: { table: "event_log", columns: "id, session_id, type, payload, at" },
  clips: { table: "mascot_clip", columns: "id, ssml, audio_path, tongue_view_key" },
  clipReviews: {
    table: "clip_review",
    columns: "id, clip_id, reviewer_id, decision, note, reviewed_at",
  },
};
