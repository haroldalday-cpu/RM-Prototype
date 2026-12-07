import "server-only";
import type { RatingCode } from "@/config/rating-scale";
import { createClient } from "@/lib/supabase/server";
import type { SessionItem } from "./live/prompt";

export type SessionRow = {
  id: string;
  child_id: string;
  target_sound_id: string;
  pair_code: string;
  status: "setup" | "live" | "ended";
  started_at: string | null;
  ended_at: string | null;
  remarks: string | null;
  current_stage: number | null;
  current_item_id: string | null;
  planned_item_ids: string[];
  created_at: string;
};

export type TrialRow = {
  id: string;
  content_item_id: string;
  stage: number;
  rating: RatingCode;
  rated_at: string;
};

const SESSION_COLUMNS =
  "id, child_id, target_sound_id, pair_code, status, started_at, ended_at, remarks, current_stage, current_item_id, planned_item_ids, created_at";

/**
 * Items usable in a session (active, clip approved) for one sound, with their
 * clips. Reads the usable_content_item view, so pending items never appear.
 */
export async function listSessionItems(soundId: string): Promise<SessionItem[]> {
  const supabase = await createClient();
  const { data: items, error } = await supabase
    .from("usable_content_item")
    .select("id, stage, text, word_position, picture_path, sort_order, clip_id")
    .eq("target_sound_id", soundId)
    .order("stage")
    .order("sort_order");
  if (error) throw new Error(`Could not load session items: ${error.message}`);
  if (!items.length) return [];

  const clipIds = [...new Set(items.map((i) => i.clip_id as string))];
  const { data: clips, error: clipError } = await supabase
    .from("mascot_clip")
    .select("id, audio_path, mouth_track, tongue_view_key")
    .in("id", clipIds)
    .eq("slp_approved", true);
  if (clipError) throw new Error(`Could not load clips: ${clipError.message}`);
  const byId = new Map(clips.map((c) => [c.id as string, c]));

  return items.flatMap((i) => {
    const clip = byId.get(i.clip_id as string);
    if (!clip) return [];
    return [
      {
        id: i.id as string,
        stage: i.stage as number,
        text: i.text as string,
        word_position: i.word_position as SessionItem["word_position"],
        picture_path: i.picture_path as string | null,
        clip: {
          audio_path: clip.audio_path as string,
          mouth_track: clip.mouth_track as unknown,
          tongue_view_key: clip.tongue_view_key as string,
        },
      },
    ];
  });
}

/** The child's current stage for a sound; stage 1 if never practised. */
export async function getCurrentStage(childId: string, soundId: string): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stage_progress")
    .select("current_stage")
    .eq("child_id", childId)
    .eq("target_sound_id", soundId)
    .maybeSingle();
  if (error) throw new Error(`Could not load stage progress: ${error.message}`);
  return (data?.current_stage as number | undefined) ?? 1;
}

export async function getSession(id: string): Promise<SessionRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("session")
    .select(SESSION_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`Could not load session: ${error.message}`);
  }
  return data as SessionRow | null;
}

export async function listTrials(sessionId: string): Promise<TrialRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trial")
    .select("id, content_item_id, stage, rating, rated_at")
    .eq("session_id", sessionId)
    .order("rated_at");
  if (error) throw new Error(`Could not load trials: ${error.message}`);
  return data as TrialRow[];
}

export type SessionListItem = SessionRow & {
  alias_code: string;
  sound_ipa: string;
  trial_count: number;
};

/** The signed-in SLP's sessions, newest first, optionally for one child. */
export async function listSessions(opts: { childId?: string; limit?: number } = {}) {
  const supabase = await createClient();
  let query = supabase
    .from("session")
    .select(SESSION_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (opts.childId) query = query.eq("child_id", opts.childId);
  const { data: sessions, error } = await query;
  if (error) throw new Error(`Could not load sessions: ${error.message}`);
  const rows = sessions as SessionRow[];
  if (!rows.length) return [];

  const [children, sounds, trials] = await Promise.all([
    supabase
      .from("child")
      .select("id, alias_code")
      .in("id", [...new Set(rows.map((s) => s.child_id))]),
    supabase.from("target_sound").select("id, ipa"),
    supabase
      .from("trial")
      .select("session_id")
      .in(
        "session_id",
        rows.map((s) => s.id),
      ),
  ]);
  for (const r of [children, sounds, trials]) {
    if (r.error) throw new Error(`Could not load sessions: ${r.error.message}`);
  }
  const alias = new Map(children.data!.map((c) => [c.id as string, c.alias_code as string]));
  const ipa = new Map(sounds.data!.map((s) => [s.id as string, s.ipa as string]));
  const counts = new Map<string, number>();
  for (const t of trials.data!)
    counts.set(t.session_id as string, (counts.get(t.session_id as string) ?? 0) + 1);

  return rows.map((s): SessionListItem => ({
    ...s,
    alias_code: alias.get(s.child_id) ?? "—",
    sound_ipa: ipa.get(s.target_sound_id) ?? "?",
    trial_count: counts.get(s.id) ?? 0,
  }));
}
