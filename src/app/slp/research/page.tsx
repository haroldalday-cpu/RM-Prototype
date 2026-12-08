import type { Metadata } from "next";
import { Suspense } from "react";
import { buttonClass } from "@/components/styles";
import { getCurrentSlp } from "@/lib/auth/dal";
import { buildResearchExport } from "@/lib/research/dataset";
import { loadResearchSource } from "@/lib/research/load";
import { SummaryView } from "./summary-view";

export const metadata: Metadata = { title: "Research data · Articulation Therapy Tool" };

export default function ResearchPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-zinc-900">Research data</h1>
        <p className="max-w-3xl text-sm text-zinc-700">
          Evaluation numbers and an anonymised export for the thesis analysis, from your own
          children only. The export has no alias codes, notes, remarks, report text or real dates.
          Every ID in it is random and new for each download, so download once per analysis.
        </p>
      </div>
      <div>
        {/* A plain link: the route returns a file, so it must not be prefetched or client-routed. */}
        <a
          href="/slp/research/export"
          download
          className={buttonClass("primary")}
          data-testid="research-export"
        >
          Download anonymised data (ZIP of CSV files)
        </a>
      </div>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <Summary />
      </Suspense>
    </div>
  );
}

async function Summary() {
  await getCurrentSlp();
  const { summary } = buildResearchExport(await loadResearchSource());
  return <SummaryView summary={summary} />;
}
