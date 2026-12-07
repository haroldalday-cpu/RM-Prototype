"use server";

import { redirect } from "next/navigation";
import { getCurrentSlp } from "@/lib/auth/dal";
import { PICTURE_BUCKET, PICTURE_TYPES } from "@/lib/content-shared";
import { echoValues, type FormState } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";
import { parseContentItem, type ItemFormField } from "@/lib/validation/content";

const ECHO = ["stage", "text", "ipa", "wordPosition", "active"] as const;

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function uploadPicture(
  supabase: Supabase,
  itemId: string,
  file: File,
): Promise<string | null> {
  const ext = PICTURE_TYPES[file.type as keyof typeof PICTURE_TYPES];
  const path = `items/${itemId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(PICTURE_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  return error ? null : path;
}

export async function createItem(
  soundId: string,
  _prev: FormState<ItemFormField>,
  form: FormData,
): Promise<FormState<ItemFormField>> {
  await getCurrentSlp();
  const values = echoValues(form, ECHO);
  const parsed = parseContentItem(form);
  if (!parsed.ok) return { errors: parsed.errors, values };
  const d = parsed.data;

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("content_item")
    .select("sort_order")
    .eq("target_sound_id", soundId)
    .eq("stage", d.stage)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await supabase
    .from("content_item")
    .insert({
      target_sound_id: soundId,
      stage: d.stage,
      text: d.text,
      ipa: d.ipa,
      word_position: d.wordPosition,
      active: d.active,
      sort_order: (last?.sort_order ?? 0) + 1,
    })
    .select("id")
    .single();
  if (error) return { error: "Could not save the item. Please try again.", values };

  let notice = "created";
  if (d.picture) {
    const path = await uploadPicture(supabase, data.id, d.picture);
    if (path) {
      await supabase.from("content_item").update({ picture_path: path }).eq("id", data.id);
    } else {
      notice = "created-no-picture";
    }
  }
  redirect(`/slp/library/items/${data.id}?notice=${notice}`);
}

export async function updateItem(
  itemId: string,
  _prev: FormState<ItemFormField>,
  form: FormData,
): Promise<FormState<ItemFormField>> {
  await getCurrentSlp();
  const values = echoValues(form, ECHO);
  const parsed = parseContentItem(form);
  if (!parsed.ok) return { errors: parsed.errors, values };
  const d = parsed.data;

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("content_item")
    .select("text, ipa, clip_id")
    .eq("id", itemId)
    .maybeSingle();
  if (!before) return { error: "This item no longer exists.", values };

  const update: Record<string, unknown> = {
    stage: d.stage,
    text: d.text,
    ipa: d.ipa,
    word_position: d.wordPosition,
    active: d.active,
  };
  if (d.picture) {
    const path = await uploadPicture(supabase, itemId, d.picture);
    if (!path)
      return { errors: { picture: "Could not upload the picture. Please try again." }, values };
    update.picture_path = path;
  } else if (d.removePicture) {
    update.picture_path = null;
  }

  const { error } = await supabase.from("content_item").update(update).eq("id", itemId);
  if (error) return { error: "Could not save the changes. Please try again.", values };

  const textChanged =
    (before.text !== d.text || (before.ipa ?? null) !== d.ipa) && before.clip_id !== null;
  redirect(`/slp/library/items/${itemId}?notice=${textChanged ? "text-changed" : "saved"}`);
}
