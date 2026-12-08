/**
 * The approved session report as a document (F7 export). Laid out for A4 so
 * the browser's "Save as PDF" gives a clean file. Only the SLP's final text
 * is shown, never the AI draft.
 */

export type PrintableReportProps = {
  finalText: string;
  approvedAt: string;
  slp: { fullName: string; licenseNo: string };
};

export const longDateInManila = (iso: string) =>
  new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "long" }).format(
    new Date(iso),
  );

export function PrintableReport({ finalText, approvedAt, slp }: PrintableReportProps) {
  return (
    <article
      className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 bg-white p-10 text-zinc-900 shadow-sm print:max-w-none print:p-0 print:shadow-none"
      data-testid="printable-report"
    >
      <header className="flex items-baseline justify-between border-b border-zinc-300 pb-3">
        <h1 className="text-xl font-semibold">Session report</h1>
        <p className="text-sm text-zinc-700">Articulation Therapy Tool</p>
      </header>

      <div className="text-[11pt] leading-relaxed whitespace-pre-wrap">{finalText}</div>

      <footer className="mt-4 flex flex-col gap-1 border-t border-zinc-300 pt-3 text-sm text-zinc-800">
        <p>
          Approved by {slp.fullName}, PRC license no. {slp.licenseNo}, on{" "}
          {longDateInManila(approvedAt)}.
        </p>
        <p>
          The summary was drafted with AI assistance, then reviewed, edited and approved by the
          speech-language pathologist.
        </p>
        <p className="text-zinc-700">Confidential. The child is identified by alias code only.</p>
      </footer>
    </article>
  );
}
