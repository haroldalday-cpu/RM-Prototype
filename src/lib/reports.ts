import "server-only";
import { createClient } from "@/lib/supabase/server";
import { buildFacts, stageChangesFromEvents, type ReportFacts } from "@/lib/report/template";
import { getSession, listTrials } from "@/lib/sessions";

export type ReportRow = {
  id: string;
  session_id: string;
  draft_text: string;
  final_text: string | null;
  status: "draft" | "approved";
  draft_generated_at: string;
  approved_at: string | null;
  edit_seconds: number | null;
};

const REPORT_COLUMNS =
  "id, session_id, draft_text, final_text, status, draft_generated_at, approved_at, edit_seconds";

export async function getReport(sessionId: string): Promise<ReportRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("report")
    .select(REPORT_COLUMNS)
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the report: ${error.message}`);
  return data as ReportRow | null;
}

/** Facts for the template part of an ended session's report. RLS limits this to the SLP's own sessions. */
export async function loadReportFacts(sessionId: string): Promise<ReportFacts | null> {
  const session = await getSession(sessionId);
  if (!session || session.status !== "ended") return null;
  const supabase = await createClient();

  const [child, sound, trials, events] = await Promise.all([
    supabase.from("child").select("alias_code").eq("id", session.child_id).maybeSingle(),
    supabase
      .from("target_sound")
      .select("ipa, label")
      .eq("id", session.target_sound_id)
      .maybeSingle(),
    listTrials(sessionId),
    supabase
      .from("event_log")
      .select("payload")
      .eq("session_id", sessionId)
      .eq("type", "stage_advanced")
      .order("at"),
  ]);
  for (const r of [child, sound, events]) {
    if (r.error) throw new Error(`Could not load the report facts: ${r.error.message}`);
  }
  if (!child.data || !sound.data) return null;

  return buildFacts({
    sessionDate: session.started_at ?? session.ended_at ?? session.created_at,
    aliasCode: child.data.alias_code as string,
    sound: { ipa: sound.data.ipa as string, label: sound.data.label as string },
    trials,
    stageChanges: stageChangesFromEvents(events.data!.map((e) => e.payload)),
    remarks: session.remarks,
  });
}
