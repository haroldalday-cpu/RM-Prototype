"use server";

import { refresh } from "next/cache";
import { getCurrentSlp } from "@/lib/auth/dal";
import type { FormState } from "@/lib/form-state";
import { generateSummary } from "@/lib/report/summary";
import { composeDraft, summaryInput } from "@/lib/report/template";
import { getReport, loadReportFacts } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { parseReportForm, type ReportField } from "@/lib/validation/report";

export type GenerateResult =
  | { ok: true; summary: "generated" | "not_configured" | "failed" | "existing" }
  | { ok: false; error: string };

/**
 * Builds the draft report for an ended session: the template part from the
 * session facts, then the language model summary from the anonymised subset.
 * Always saved as a draft (the database refuses anything else). Does nothing
 * if the session already has a report.
 */
export async function generateReport(sessionId: string): Promise<GenerateResult> {
  await getCurrentSlp();
  if (await getReport(sessionId)) return { ok: true, summary: "existing" };

  const facts = await loadReportFacts(sessionId);
  if (!facts) return { ok: false, error: "The report can be drafted once the session has ended." };

  const summary = await generateSummary(summaryInput(facts));
  const draft = composeDraft(facts, summary.status === "generated" ? summary.text : null);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("report")
    .insert({ session_id: sessionId, draft_text: draft })
    .select("id")
    .single();
  if (error) {
    // Another tab drafted it first.
    if (error.code === "23505") return { ok: true, summary: "existing" };
    return { ok: false, error: "Could not save the report draft. Please try again." };
  }

  const { error: logError } = await supabase.from("event_log").insert({
    session_id: sessionId,
    type: "report_generated",
    payload: {
      report_id: data.id,
      summary: summary.status,
      ...(summary.status === "generated"
        ? { model: summary.model, sentences: summary.sentences }
        : {}),
      ...(summary.status === "failed" ? { reason: summary.reason } : {}),
    },
  });
  if (logError) console.warn(`event_log report_generated not saved: ${logError.message}`);

  refresh();
  return { ok: true, summary: summary.status };
}

/** Form version of generateReport, for the "Draft the report" button. */
export async function generateReportFromForm(_prev: FormState, form: FormData): Promise<FormState> {
  const sessionId = form.get("sessionId");
  if (typeof sessionId !== "string" || !sessionId) return { error: "Missing session." };
  const result = await generateReport(sessionId);
  return result.ok ? {} : { error: result.error };
}

/**
 * Saves the SLP's edits, or approves the report. Approval happens only here,
 * only when the SLP pressed the Approve button (intent=approve), and only
 * from draft: the database rejects any change to an approved report.
 */
export async function saveReport(
  _prev: FormState<ReportField>,
  form: FormData,
): Promise<FormState<ReportField>> {
  await getCurrentSlp();
  const parsed = parseReportForm(form);
  if (!parsed.ok) return { errors: parsed.errors };
  const { sessionId, intent, finalText, editSeconds } = parsed.data;

  const report = await getReport(sessionId);
  if (!report) return { error: "This report no longer exists." };
  if (report.status === "approved") return { error: "This report is already approved." };

  const totalSeconds = (report.edit_seconds ?? 0) + editSeconds;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("report")
    .update({
      final_text: finalText,
      edit_seconds: totalSeconds,
      ...(intent === "approve" ? { status: "approved" } : {}),
    })
    .eq("id", report.id)
    .eq("status", "draft")
    .select("id");
  if (error || !data?.length) {
    return { error: "Could not save the report. Please try again." };
  }

  if (intent === "approve") {
    const { error: logError } = await supabase.from("event_log").insert({
      session_id: sessionId,
      type: "report_approved",
      payload: {
        report_id: report.id,
        edit_seconds: totalSeconds,
        edited: finalText !== report.draft_text.trim(),
      },
    });
    if (logError) console.warn(`event_log report_approved not saved: ${logError.message}`);
  }

  refresh();
  return { success: intent === "approve" ? "Report approved." : "Edits saved." };
}
