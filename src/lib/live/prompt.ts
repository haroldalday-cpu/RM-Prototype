import { clipAudioUrl, pictureUrl } from "@/lib/content-shared";
import { normaliseTrack } from "@/lib/mascot/lipsync";
import type { Prompt } from "./protocol";

/** A usable item with its approved clip, as the SLP device holds it. */
export type SessionItem = {
  id: string;
  stage: number;
  text: string;
  word_position: "initial" | "medial" | "final" | null;
  picture_path: string | null;
  clip: { audio_path: string; mouth_track: unknown; tongue_view_key: string };
};

/**
 * What the child device receives for an item: media and animation only.
 * No item text, alias code or other personal data.
 */
export function buildPrompt(item: SessionItem, supabaseUrl?: string): Prompt {
  return {
    itemId: item.id,
    stage: item.stage,
    pictureUrl:
      item.stage >= 3 && item.picture_path ? pictureUrl(item.picture_path, supabaseUrl) : null,
    clip: {
      audioUrl: clipAudioUrl(item.clip.audio_path, supabaseUrl),
      mouthTrack: normaliseTrack(item.clip.mouth_track),
      tongueViewKey: item.clip.tongue_view_key,
    },
  };
}
