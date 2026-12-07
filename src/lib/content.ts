import "server-only";
import { createClient } from "@/lib/supabase/server";
import { itemStatus, type ItemStatus } from "./content-shared";

export type TargetSound = {
  id: string;
  ipa: string;
  label: string;
  description: string | null;
  is_placeholder: boolean;
};

export type LibraryItem = {
  id: string;
  target_sound_id: string;
  stage: number;
  text: string;
  ipa: string | null;
  word_position: "initial" | "medial" | "final" | null;
  picture_path: string | null;
  active: boolean;
  sort_order: number;
  status: ItemStatus;
};

type ItemRow = Omit<LibraryItem, "status"> & { clip: { slp_approved: boolean } | null };

const ITEM_COLUMNS =
  "id, target_sound_id, stage, text, ipa, word_position, picture_path, active, sort_order, clip:mascot_clip(slp_approved)";

function withStatus(row: ItemRow): LibraryItem {
  const { clip, ...rest } = row;
  return {
    ...rest,
    status: itemStatus({ active: row.active, clipApproved: !!clip?.slp_approved }),
  };
}

export async function listSounds(): Promise<TargetSound[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("target_sound")
    .select("id, ipa, label, description, is_placeholder")
    .order("sort_order");
  if (error) throw new Error(`Could not load target sounds: ${error.message}`);
  return data as TargetSound[];
}

export async function getSound(id: string): Promise<TargetSound | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("target_sound")
    .select("id, ipa, label, description, is_placeholder")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`Could not load target sound: ${error.message}`);
  }
  return data as TargetSound | null;
}

/** All items, optionally for one sound, with their session-readiness status. */
export async function listItems(filter: { soundId?: string } = {}): Promise<LibraryItem[]> {
  const supabase = await createClient();
  let query = supabase.from("content_item").select(ITEM_COLUMNS).order("stage").order("sort_order");
  if (filter.soundId) query = query.eq("target_sound_id", filter.soundId);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load content items: ${error.message}`);
  return (data as unknown as ItemRow[]).map(withStatus);
}

export async function getItem(id: string): Promise<LibraryItem | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content_item")
    .select(ITEM_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`Could not load content item: ${error.message}`);
  }
  return data ? withStatus(data as unknown as ItemRow) : null;
}

/**
 * Items that may be used in a session (active, clip approved), from the
 * usable_content_item view. Session setup must use this, never listItems().
 */
export async function listUsableItems(soundId: string, stage?: number) {
  const supabase = await createClient();
  let query = supabase
    .from("usable_content_item")
    .select("id, stage, text, word_position, picture_path, clip_id, sort_order")
    .eq("target_sound_id", soundId)
    .order("stage")
    .order("sort_order");
  if (stage) query = query.eq("stage", stage);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load usable content: ${error.message}`);
  return data;
}
