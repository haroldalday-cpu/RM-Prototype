"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { FormAlert, SubmitButton, buttonClass, describedBy, inputClass } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { DRAFT_LABEL } from "@/lib/report/template";
import type { ReportField } from "@/lib/validation/report";
import { generateReportFromForm, saveReport } from "./report-actions";

export type ReportView = {
  draft_text: string;
  final_text: string | null;
  status: "draft" | "approved";
  draft_generated_at: string;
  approved_at: string | null;
  edit_seconds: number | null;
};

type SaveAction = (s: FormState<ReportField>, f: FormData) => Promise<FormState<ReportField>>;
type GenerateAction = (s: FormState, f: FormData) => Promise<FormState>;

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });

function minutes(seconds: number | null) {
  const s = seconds ?? 0;
  return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`;
}

/** The session report (F7): draft it, edit it, approve it. */
export function ReportPanel({
  sessionId,
  report,
  saveAction = saveReport,
  generateAction = generateReportFromForm,
}: {
  sessionId: string;
  report: ReportView | null;
  saveAction?: SaveAction;
  generateAction?: GenerateAction;
}) {
  return (
    <section aria-labelledby="report-heading" className="flex max-w-3xl flex-col gap-3">
      <h2 id="report-heading" className="text-lg font-semibold text-zinc-900">
        Session report
      </h2>
      {!report ? (
        <GenerateForm sessionId={sessionId} action={generateAction} />
      ) : report.status === "approved" ? (
        <ApprovedReport sessionId={sessionId} report={report} />
      ) : (
        <DraftEditor sessionId={sessionId} report={report} action={saveAction} />
      )}
    </section>
  );
}

function GenerateForm({ sessionId, action }: { sessionId: string; action: GenerateAction }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col items-start gap-2">
      <p className="text-sm text-zinc-700">
        No report yet. The draft fills in the session facts and adds a short AI-written summary for
        you to review.
      </p>
      <input type="hidden" name="sessionId" value={sessionId} />
      <FormAlert error={state.error} />
      <SubmitButton pendingText="Drafting…">Draft the report</SubmitButton>
    </form>
  );
}

function ApprovedReport({ sessionId, report }: { sessionId: string; report: ReportView }) {
  return (
    <div className="flex flex-col gap-2" data-testid="report-approved">
      <p className="text-sm text-zinc-700">
        <span className="mr-2 rounded bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-900">
          Approved
        </span>
        Approved by you {report.approved_at ? fmt(report.approved_at) : ""} · review time{" "}
        {minutes(report.edit_seconds)}
      </p>
      <pre className="whitespace-pre-wrap rounded-md border border-zinc-300 bg-white p-4 font-sans text-sm text-zinc-900">
        {report.final_text}
      </pre>
      <div>
        {/* Only approved reports can be exported: drafts never leave the app as a document. */}
        <a
          href={`/slp/sessions/${sessionId}/report`}
          className={buttonClass("secondary")}
          data-testid="report-export"
        >
          Export as PDF
        </a>
      </div>
    </div>
  );
}

/**
 * Time the page is visible while the draft is open, sent with each save as
 * edit_seconds. Hidden tabs do not count.
 */
function useEditClock() {
  const clock = useRef({ totalMs: 0, since: null as number | null });

  useEffect(() => {
    const c = clock.current;
    const start = () => {
      if (c.since === null) c.since = performance.now();
    };
    const stop = () => {
      if (c.since !== null) {
        c.totalMs += performance.now() - c.since;
        c.since = null;
      }
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? stop() : start());
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  /** Seconds since the last call, then restarts the count. */
  return () => {
    const c = clock.current;
    const now = performance.now();
    const ms = c.totalMs + (c.since === null ? 0 : now - c.since);
    c.totalMs = 0;
    if (c.since !== null) c.since = now;
    return Math.round(ms / 1000);
  };
}

function DraftEditor({
  sessionId,
  report,
  action,
}: {
  sessionId: string;
  report: ReportView;
  action: SaveAction;
}) {
  const [state, formAction] = useActionState(action, {});
  const [text, setText] = useState(report.final_text ?? report.draft_text);
  const takeSeconds = useEditClock();
  const secondsRef = useRef<HTMLInputElement>(null);
  const error = state.errors?.finalText;

  return (
    <form
      action={formAction}
      onSubmit={() => {
        if (secondsRef.current) secondsRef.current.value = String(takeSeconds());
      }}
      className="flex flex-col gap-3"
    >
      <p
        role="note"
        data-testid="draft-label"
        className="rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900"
      >
        {DRAFT_LABEL}
      </p>
      <p className="text-sm text-zinc-700">
        Drafted {fmt(report.draft_generated_at)}. Check every line: the facts come from the session,
        the summary was written by a language model. The report is approved only when you press
        Approve, and cannot be changed after that.
      </p>
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="editSeconds" defaultValue="0" ref={secondsRef} />
      <label htmlFor="finalText" className="text-sm font-medium text-zinc-900">
        Report text
      </label>
      <textarea
        id="finalText"
        name="finalText"
        rows={22}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={`${inputClass} font-mono text-sm`}
        {...describedBy("finalText", { error })}
      />
      {error ? (
        <p id="finalText-error" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {text !== report.draft_text ? (
        <details>
          <summary className="cursor-pointer text-sm text-teal-800 underline">
            Original draft
          </summary>
          <pre className="mt-2 whitespace-pre-wrap rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700">
            {report.draft_text}
          </pre>
        </details>
      ) : null}
      <FormAlert error={state.error} success={state.success} />
      <div className="flex flex-wrap gap-3">
        <IntentButton intent="save" variant="secondary">
          Save edits
        </IntentButton>
        <IntentButton intent="approve" variant="primary">
          Approve
        </IntentButton>
      </div>
    </form>
  );
}

function IntentButton({
  intent,
  variant,
  children,
}: {
  intent: "save" | "approve";
  variant: "primary" | "secondary";
  children: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      className={buttonClass(variant)}
    >
      {children}
    </button>
  );
}
