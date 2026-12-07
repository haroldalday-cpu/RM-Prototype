"use server";

import { refresh } from "next/cache";
import { getCurrentSlp } from "@/lib/auth/dal";
import type { FormState } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";
import { parseClipReview, type ClipReviewField } from "@/lib/validation/review";

/**
 * Approve or reject a mascot clip (F4). The decision is made in the database
 * by review_clip(), which checks can_review_content and logs the note.
 */
export async function reviewClip(
  _prev: FormState<ClipReviewField>,
  form: FormData,
): Promise<FormState<ClipReviewField>> {
  const slp = await getCurrentSlp();
  if (!slp.canReviewContent) return { error: "Only content reviewers can review clips." };
  const parsed = parseClipReview(form);
  if (!parsed.ok)
    return { errors: parsed.errors, values: { note: String(form.get("note") ?? "") } };
  const { clipId, decision, note } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_clip", {
    p_clip_id: clipId,
    p_decision: decision,
    p_note: note,
  });
  if (error) return { error: "Could not save the decision. Please try again." };
  refresh();
  return { success: decision === "approved" ? "Clip approved." : "Clip rejected." };
}
