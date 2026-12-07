import "server-only";
import { clipState, type PipelineItem } from "@/lib/clips/pipeline";
import { normaliseTrack, type MouthCue } from "@/lib/mascot/lipsync";
import { createClient } from "@/lib/supabase/server";

/** A clip waiting for a content reviewer (F4). */
export type ReviewClip = {
  clipId: string;
  itemId: string;
  itemText: string;
  itemIpa: string | null;
  stage: number;
  sound: { ipa: string; label: string };
  ssml: string;
  audioPath: string;
  mouthTrack: MouthCue[];
  tongueViewKey: string;
  createdAt: string;
};

export type ReviewDecision = {
  id: string;
  decision: "approved" | "rejected";
  note: string | null;
  reviewedAt: string;
  itemText: string | null;
  soundIpa: string | null;
};

type Row = {
  id: string;
  text: string;
  ipa: string | null;
  stage: number;
  active: boolean;
  sound: { ipa: string; label: string; tongue_view_key: string };
  clip: {
    id: string;
    ssml: string;
    audio_path: string;
    mouth_track: unknown;
    tongue_view_key: string;
    slp_approved: boolean;
    created_at: string;
    clip_review: { decision: "approved" | "rejected"; reviewed_at: string }[];
  } | null;
};

/** Clips linked to an item, not approved, and not rejected since they were made. Oldest first. */
export async function listReviewQueue(): Promise<ReviewClip[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content_item")
    .select(
      "id, text, ipa, stage, active, sound:target_sound(ipa, label, tongue_view_key), clip:mascot_clip(id, ssml, audio_path, mouth_track, tongue_view_key, slp_approved, created_at, clip_review(decision, reviewed_at))",
    )
    .not("clip_id", "is", null);
  if (error) throw new Error(`Could not load the review queue: ${error.message}`);

  return (data as unknown as Row[])
    .filter((r) => {
      if (!r.clip) return false;
      const item: PipelineItem = {
        id: r.id,
        text: r.text,
        ipa: r.ipa,
        stage: r.stage,
        active: r.active,
        sound: { ipa: r.sound.ipa, tongueViewKey: r.sound.tongue_view_key },
        clip: {
          id: r.clip.id,
          audioPath: r.clip.audio_path,
          approved: r.clip.slp_approved,
          reviews: r.clip.clip_review.map((v) => ({
            decision: v.decision,
            reviewedAt: v.reviewed_at,
          })),
        },
      };
      return clipState(item) === "pending";
    })
    .map((r) => ({
      clipId: r.clip!.id,
      itemId: r.id,
      itemText: r.text,
      itemIpa: r.ipa,
      stage: r.stage,
      sound: { ipa: r.sound.ipa, label: r.sound.label },
      ssml: r.clip!.ssml,
      audioPath: r.clip!.audio_path,
      mouthTrack: normaliseTrack(r.clip!.mouth_track),
      tongueViewKey: r.clip!.tongue_view_key,
      createdAt: r.clip!.created_at,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** The latest review decisions with their notes (section 11: clip approval and rejection notes). */
export async function listRecentDecisions(limit = 20): Promise<ReviewDecision[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clip_review")
    .select(
      "id, decision, note, reviewed_at, clip:mascot_clip(items:content_item(text, sound:target_sound(ipa)))",
    )
    .order("reviewed_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load review decisions: ${error.message}`);
  type R = {
    id: string;
    decision: "approved" | "rejected";
    note: string | null;
    reviewed_at: string;
    clip: { items: { text: string; sound: { ipa: string } | null }[] } | null;
  };
  return (data as unknown as R[]).map((r) => {
    const item = r.clip?.items?.[0];
    return {
      id: r.id,
      decision: r.decision,
      note: r.note,
      reviewedAt: r.reviewed_at,
      itemText: item?.text ?? null,
      soundIpa: item?.sound?.ipa ?? null,
    };
  });
}
