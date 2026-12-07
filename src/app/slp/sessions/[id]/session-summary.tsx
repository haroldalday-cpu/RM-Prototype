import Link from "next/link";
import { RATING_SCALE } from "@/config/rating-scale";
import { stageName } from "@/config/stages";
import { statsByStage } from "@/lib/live/session-logic";
import type { SessionRow, TrialRow } from "@/lib/sessions";
import { ReportPanel, type ReportView } from "./report-panel";

/** An ended session: ratings per stage and the session report (F7). */
export function SessionSummary({
  childAlias,
  childId,
  sound,
  session,
  trials,
  itemText,
  report,
}: {
  childAlias: string;
  childId: string;
  sound: { ipa: string; label: string };
  session: SessionRow;
  trials: TrialRow[];
  itemText: Map<string, string>;
  report: ReportView | null;
}) {
  const byStage = statsByStage(trials);
  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "—";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-2xl font-semibold text-zinc-900">
          <Link href={`/slp/children/${childId}`} className="font-mono underline">
            {childAlias}
          </Link>{" "}
          · <span className="font-mono">/{sound.ipa}/</span>
        </h1>
        <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs font-semibold text-zinc-800">
          Ended
        </span>
      </header>
      <p className="text-sm text-zinc-700">
        Started {fmt(session.started_at)} · Ended {fmt(session.ended_at)} · {trials.length} trials
      </p>

      <table
        className="w-full max-w-2xl border-collapse text-left text-sm"
        data-testid="summary-by-stage"
      >
        <thead>
          <tr className="border-b border-zinc-300 text-zinc-700">
            <th scope="col" className="py-2 pr-4 font-medium">
              Stage
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Trials
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Correct
            </th>
            <th scope="col" className="py-2 font-medium">
              % correct
            </th>
          </tr>
        </thead>
        <tbody>
          {byStage.map((s) => (
            <tr key={s.stage} className="border-b border-zinc-200">
              <td className="py-2 pr-4 text-zinc-900">
                {s.stage}. {stageName(s.stage)}
              </td>
              <td className="py-2 pr-4 text-zinc-900">{s.trials}</td>
              <td className="py-2 pr-4 text-zinc-900">{s.correct}</td>
              <td className="py-2 text-zinc-900">{s.percentCorrect ?? "—"}%</td>
            </tr>
          ))}
        </tbody>
      </table>

      {session.remarks ? (
        <section>
          <h2 className="text-sm font-semibold text-zinc-900">Remarks</h2>
          <p className="whitespace-pre-wrap text-sm text-zinc-800">{session.remarks}</p>
        </section>
      ) : null}

      <ReportPanel sessionId={session.id} report={report} />

      <details className="max-w-2xl">
        <summary className="cursor-pointer text-sm text-teal-800 underline">All ratings</summary>
        <ol className="mt-2 flex flex-col gap-1 text-sm text-zinc-900">
          {trials.map((t) => (
            <li key={t.id}>
              Stage {t.stage} · {itemText.get(t.content_item_id) ?? "item"} ·{" "}
              {RATING_SCALE.find((r) => r.code === t.rating)?.label ?? t.rating}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
