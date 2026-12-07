"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentSlp } from "@/lib/auth/dal";
import { echoValues, type FormState } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";
import { parseChildCreate, parseChildUpdate, type ChildField } from "@/lib/validation/child";

const ECHO = [
  "aliasCode",
  "ageYears",
  "repairDate",
  "notes",
  "consentOnFile",
  "exclusionConfirmed",
] as const;

export async function createChild(
  _prev: FormState<ChildField>,
  form: FormData,
): Promise<FormState<ChildField>> {
  await getCurrentSlp();
  const values = echoValues(form, ECHO);
  const parsed = parseChildCreate(form);
  if (!parsed.ok) return { errors: parsed.errors, values };

  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("child")
    .insert({
      alias_code: d.aliasCode,
      age_years: d.ageYears,
      repair_date: d.repairDate,
      notes: d.notes,
      consent_on_file: d.consentOnFile,
      exclusion_confirmed: d.exclusionConfirmed,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return {
        errors: { aliasCode: "This alias code is already in use. Choose another." },
        values,
      };
    }
    return { error: "Could not save the child profile. Please try again.", values };
  }
  redirect(`/slp/children/${data.id}?saved=1`);
}

export async function updateChild(
  childId: string,
  _prev: FormState<ChildField>,
  form: FormData,
): Promise<FormState<ChildField>> {
  await getCurrentSlp();
  const values = echoValues(form, ECHO);
  const parsed = parseChildUpdate(form);
  if (!parsed.ok) return { errors: parsed.errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("child")
    .update({
      age_years: parsed.data.ageYears,
      repair_date: parsed.data.repairDate,
      notes: parsed.data.notes,
    })
    .eq("id", childId)
    .select("id");

  if (error || !data?.length) {
    return { error: "Could not save the changes. Please try again.", values };
  }
  refresh();
  return { success: "Changes saved.", values };
}

/** Archive hides a child from the main list; nothing is deleted. */
export async function setChildArchived(childId: string, archived: boolean): Promise<void> {
  await getCurrentSlp();
  const supabase = await createClient();
  const { error } = await supabase
    .from("child")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", childId);
  if (error) throw new Error("Could not update the child profile.");
  redirect(archived ? "/slp/children" : `/slp/children/${childId}`);
}
