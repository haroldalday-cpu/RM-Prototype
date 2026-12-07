import type { MouthCue } from "@/lib/mascot/lipsync";
import { buildSsml, dialogText, type ClipVoice } from "./ssml";

/**
 * The mascot clip pipeline (PRD F4), with every outside service injected so
 * it can be tested: SSML -> TTS audio -> Storage -> Rhubarb mouth track ->
 * new clip linked to the item, NOT approved. The item stays out of sessions
 * until a content reviewer approves the clip.
 */

export type ClipState = "none" | "placeholder" | "approved" | "pending" | "rejected";

export type PipelineItem = {
  id: string;
  text: string;
  ipa: string | null;
  stage: number;
  active: boolean;
  sound: { ipa: string; tongueViewKey: string };
  clip: {
    id: string;
    audioPath: string;
    approved: boolean;
    reviews: { decision: "approved" | "rejected"; reviewedAt: string }[];
  } | null;
};

export function clipState(item: PipelineItem): ClipState {
  const c = item.clip;
  if (!c) return "none";
  // Seed placeholders are approved clips with no audio file. An unapproved one
  // (the demo seed's) is reviewed like any other clip.
  if (c.audioPath.startsWith("placeholder/") && c.approved) return "placeholder";
  if (c.approved) return "approved";
  const latest = [...c.reviews].sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt))[0];
  return latest?.decision === "rejected" ? "rejected" : "pending";
}

export type SelectOptions = {
  /** Only these items, whatever their state (an approved clip is replaced and goes back to review). */
  itemIds?: string[];
  /** Also replace seed placeholder clips (their items stay out of sessions until approved). */
  includePlaceholders?: boolean;
  /** At most this many items. */
  limit?: number;
};

/** Items that need a clip: none yet, or the last one was rejected. */
export function selectItems(items: PipelineItem[], opts: SelectOptions = {}): PipelineItem[] {
  const chosen = opts.itemIds?.length
    ? items.filter((i) => opts.itemIds!.includes(i.id))
    : items.filter((i) => {
        const s = clipState(i);
        return (
          s === "none" || s === "rejected" || (s === "placeholder" && !!opts.includePlaceholders)
        );
      });
  return opts.limit ? chosen.slice(0, opts.limit) : chosen;
}

export type PipelineDeps = {
  synthesize(ssml: string): Promise<Uint8Array>;
  lipSync(wav: Uint8Array, dialog: string): Promise<MouthCue[]>;
  upload(path: string, wav: Uint8Array): Promise<void>;
  removeUpload(path: string): Promise<void>;
  attach(clip: {
    itemId: string;
    clipId: string;
    ssml: string;
    audioPath: string;
    mouthTrack: MouthCue[];
    tongueViewKey: string;
  }): Promise<void>;
  newId(): string;
  log(line: string): void;
};

export type ItemResult =
  | { itemId: string; ok: true; clipId: string; audioPath: string; cues: number }
  | { itemId: string; ok: false; step: "tts" | "lipsync" | "upload" | "save"; error: string };

export function clipAudioPath(itemId: string, clipId: string): string {
  return `clips/${itemId}/${clipId}.wav`;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function buildClip(
  item: PipelineItem,
  deps: PipelineDeps,
  voice?: ClipVoice,
): Promise<ItemResult> {
  const source = { text: item.text, ipa: item.ipa, stage: item.stage, soundIpa: item.sound.ipa };
  const ssml = buildSsml(source, voice);

  let wav: Uint8Array;
  try {
    wav = await deps.synthesize(ssml);
  } catch (e) {
    return { itemId: item.id, ok: false, step: "tts", error: message(e) };
  }

  let track: MouthCue[];
  try {
    track = await deps.lipSync(wav, dialogText(source));
  } catch (e) {
    return { itemId: item.id, ok: false, step: "lipsync", error: message(e) };
  }

  const clipId = deps.newId();
  const audioPath = clipAudioPath(item.id, clipId);
  try {
    await deps.upload(audioPath, wav);
  } catch (e) {
    return { itemId: item.id, ok: false, step: "upload", error: message(e) };
  }

  try {
    await deps.attach({
      itemId: item.id,
      clipId,
      ssml,
      audioPath,
      mouthTrack: track,
      tongueViewKey: item.sound.tongueViewKey,
    });
  } catch (e) {
    await deps.removeUpload(audioPath).catch(() => undefined);
    return { itemId: item.id, ok: false, step: "save", error: message(e) };
  }
  return { itemId: item.id, ok: true, clipId, audioPath, cues: track.length };
}

/** Builds clips one item at a time; one failure does not stop the rest. */
export async function runPipeline(
  items: PipelineItem[],
  deps: PipelineDeps,
  voice?: ClipVoice,
): Promise<ItemResult[]> {
  const results: ItemResult[] = [];
  for (const [i, item] of items.entries()) {
    const r = await buildClip(item, deps, voice);
    deps.log(
      `[${i + 1}/${items.length}] ${JSON.stringify(item.text)} ` +
        (r.ok
          ? `clip ${r.clipId}, ${r.cues} mouth cues, pending review`
          : `FAILED at ${r.step}: ${r.error}`),
    );
    results.push(r);
  }
  return results;
}
