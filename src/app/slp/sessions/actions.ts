"use server";

import { redirect } from "next/navigation";
import { getCurrentSlp } from "@/lib/auth/dal";
import type { FormState } from "@/lib/form-state";
import { listSessionItems } from "@/lib/sessions";
import { createClient } from "@/lib/supabase/server";
import { parseSessionSetup, type SessionSetupField } from "@/lib/validation/session";

export async function createSession(
  _prev: FormState<SessionSetupField>,
  form: FormData,
): Promise<FormState<SessionSetupField>> {
  await getCurrentSlp();
  const parsed = parseSessionSetup(form);
  if (!parsed.ok) return { errors: parsed.errors };
  const { childId, soundId, stage, itemIds } = parsed.data;

  // Only usable items at the starting stage may be planned (F3: pending items are blocked).
  const usable = new Set(
    (await listSessionItems(soundId)).filter((i) => i.stage === stage).map((i) => i.id),
  );
  const planned = itemIds.filter((id) => usable.has(id));
  if (!planned.length) {
    return { errors: { itemIds: "None of the chosen items can be used. Choose again." } };
  }

  const supabase = await createClient();
  // A new pair code is drawn for each attempt; retry once on the rare clash.
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await supabase
      .from("session")
      .insert({
        child_id: childId,
        target_sound_id: soundId,
        current_stage: stage,
        current_item_id: planned[0],
        planned_item_ids: planned,
      })
      .select("id")
      .single();
    if (!error) redirect(`/slp/sessions/${data.id}`);
    if (error.code !== "23505") {
      return { error: "Could not create the session. Check the child and try again." };
    }
  }
  return { error: "Could not create the session. Please try again." };
}
