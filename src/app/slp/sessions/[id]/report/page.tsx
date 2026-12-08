import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSlp } from "@/lib/auth/dal";
import { getReport } from "@/lib/reports";
import { PrintButton } from "./print-button";
import { PrintableReport } from "./printable-report";

export const metadata: Metadata = { title: "Session report · Articulation Therapy Tool" };

export default function ReportExportPage({ params }: PageProps<"/slp/sessions/[id]/report">) {
  return (
    <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
      <ReportExport params={params} />
    </Suspense>
  );
}

async function ReportExport({ params }: Pick<PageProps<"/slp/sessions/[id]/report">, "params">) {
  const slp = await getCurrentSlp();
  const { id } = await params;
  const report = await getReport(id); // RLS: only the SLP's own sessions
  if (!report) notFound();

  const back = (
    <Link href={`/slp/sessions/${id}`} className="text-sm text-teal-800 underline">
      ← Session
    </Link>
  );

  if (report.status !== "approved" || !report.final_text || !report.approved_at) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p className="text-zinc-800" data-testid="report-not-approved">
          Only an approved report can be exported. Review the draft and click Approve first.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        {back}
        <div className="flex items-center gap-3">
          <p className="text-sm text-zinc-700">In the print dialog, choose “Save as PDF”.</p>
          <PrintButton />
        </div>
      </div>
      <PrintableReport
        finalText={report.final_text}
        approvedAt={report.approved_at}
        slp={{ fullName: slp.fullName, licenseNo: slp.licenseNo }}
      />
    </div>
  );
}
