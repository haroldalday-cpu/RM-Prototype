import { SUMMARY_MISSING } from "@/lib/report/template";
import { readString, type Parsed } from "./common";

export type ReportField = "finalText";
export type ReportIntent = "save" | "approve";

export type ReportFormInput = {
  sessionId: string;
  intent: ReportIntent;
  finalText: string;
  /** Seconds spent editing since the last save, clamped to 0 to 24 hours. */
  editSeconds: number;
};

export const MAX_REPORT_LENGTH = 20_000;
const MAX_EDIT_SECONDS = 24 * 60 * 60;

export function parseReportForm(form: FormData): Parsed<ReportFormInput, ReportField> {
  const sessionId = readString(form, "sessionId");
  const intent: ReportIntent = readString(form, "intent") === "approve" ? "approve" : "save";
  // Keep the SLP's line breaks; only trim the ends.
  const raw = form.get("finalText");
  const finalText = (typeof raw === "string" ? raw : "").replace(/\r\n/g, "\n").trim();
  const seconds = Number.parseInt(readString(form, "editSeconds"), 10);
  const editSeconds = Number.isFinite(seconds)
    ? Math.min(Math.max(seconds, 0), MAX_EDIT_SECONDS)
    : 0;

  if (!finalText) return { ok: false, errors: { finalText: "The report cannot be empty." } };
  if (finalText.length > MAX_REPORT_LENGTH) {
    return {
      ok: false,
      errors: { finalText: `Keep the report under ${MAX_REPORT_LENGTH} characters.` },
    };
  }
  if (intent === "approve" && finalText.includes(SUMMARY_MISSING)) {
    return {
      ok: false,
      errors: { finalText: "Write the summary in place of the bracketed note before approving." },
    };
  }
  return { ok: true, data: { sessionId, intent, finalText, editSeconds } };
}
