/**
 * Content library helpers usable on server and client.
 */

export type ItemStatus = "ready" | "pending" | "inactive";

/**
 * Mirrors the public.usable_content_item view: an item is usable in a session
 * only when it is active and its clip is SLP-approved (principle 3, F3).
 */
export function itemStatus(item: { active: boolean; clipApproved: boolean }): ItemStatus {
  if (!item.active) return "inactive";
  return item.clipApproved ? "ready" : "pending";
}

export const STATUS_LABEL: Record<ItemStatus, string> = {
  ready: "Ready",
  pending: "Clip pending approval",
  inactive: "Inactive",
};

export const PICTURE_BUCKET = "content-pictures";
export const PICTURE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;
export const PICTURE_MAX_BYTES = 2 * 1024 * 1024;

export const CLIP_BUCKET = "mascot-clips";

function publicObjectUrl(bucket: string, path: string, supabaseUrl: string | undefined) {
  if (!supabaseUrl) return null;
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${bucket}/${encoded}`;
}

/** Public URL of a picture in the content-pictures bucket. */
export function pictureUrl(
  path: string,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  return publicObjectUrl(PICTURE_BUCKET, path, supabaseUrl);
}

/** Public URL of a clip's audio, or null for placeholder clips with no audio file. */
export function clipAudioUrl(
  audioPath: string,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  if (isPlaceholderAudio(audioPath)) return null;
  return publicObjectUrl(CLIP_BUCKET, audioPath, supabaseUrl);
}

/** Placeholder clips from seed data have no audio file yet (replaced in milestone 8). */
export function isPlaceholderAudio(audioPath: string): boolean {
  return audioPath.startsWith("placeholder/");
}

/** Counts per stage and status, for the library overview. */
export function summarise(items: { stage: number; status: ItemStatus }[]) {
  const out: Record<number, Record<ItemStatus, number>> = {};
  for (const item of items) {
    out[item.stage] ??= { ready: 0, pending: 0, inactive: 0 };
    out[item.stage][item.status] += 1;
  }
  return out;
}
