import type { EvaluationSummary } from "@/lib/research/dataset";

/** Evaluation numbers for the thesis (PRD section 11), from the same data as the export. */

const EVENT_LABELS: Record<string, string> = {
  session_started: "Sessions started",
  session_ended: "Sessions ended",
  trial_rated: "Ratings",
  stage_advanced: "Stage advances",
  prediction_viewed: "Predictions viewed",
  report_generated: "Reports drafted",
  report_approved: "Reports approved",
};

const SOURCE_LABELS: Record<string, string> = {
  generated: "Summary written by the language model",
  not_configured: "No language model configured",
  failed: "Language model call failed",
  unknown: "Not logged",
};

const show = (n: number | null, unit = "") => (n === null ? "n/a" : `${n}${unit}`);

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-zinc-200 py-1">
      <dt className="text-zinc-700">{label}</dt>
      <dd className="font-medium text-zinc-900 tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `card-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-white p-4"
    >
      <h2 id={id} className="font-semibold text-zinc-900">
        {title}
      </h2>
      <dl className="text-sm">{children}</dl>
    </section>
  );
}

export function SummaryView({ summary }: { summary: EvaluationSummary }) {
  const { predictions, reports, clips } = summary;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title="Data">
        <Stat label="Children" value={String(summary.participants)} />
        <Stat label="Ended sessions" value={String(summary.sessionsEnded)} />
        <Stat label="Ratings" value={String(summary.trials)} />
      </Card>

      <Card title="Prediction accuracy">
        <Stat label="Predictions made" value={String(predictions.total)} />
        <Stat
          label="With a next session to compare"
          value={String(predictions.withActual)}
          testId="predictions-with-actual"
        />
        <Stat
          label="Mean absolute error, all methods"
          value={show(predictions.mae, " points")}
          testId="mae"
        />
        {predictions.byMethod.map((m) => (
          <Stat
            key={m.method}
            label={`Mean absolute error, ${m.method === "ml" ? "ML" : "trend"} method (${m.predictions})`}
            value={show(m.mae, " points")}
          />
        ))}
      </Card>

      <Card title="Report documentation">
        <Stat label="Reports drafted" value={String(reports.drafted)} />
        <Stat label="Reports approved" value={String(reports.approved)} />
        <Stat
          label="Mean edit time per approved report"
          value={show(reports.meanEditSeconds, " s")}
          testId="mean-edit-seconds"
        />
        <Stat label="Median edit time" value={show(reports.medianEditSeconds, " s")} />
        <Stat label="Approved reports the SLP changed" value={show(reports.percentEdited, "%")} />
        <Stat
          label="Mean share of draft words changed"
          value={show(reports.meanPercentChanged, "%")}
        />
        {Object.entries(reports.summarySources).map(([source, n]) => (
          <Stat key={source} label={SOURCE_LABELS[source] ?? source} value={String(n)} />
        ))}
      </Card>

      <Card title="Mascot clip reviews">
        <Stat label="Pipeline clips approved" value={String(clips.approved)} />
        <Stat label="Pipeline clips rejected" value={String(clips.rejected)} />
        <Stat label="Rejections with a note" value={String(clips.rejectedWithNote)} />
      </Card>

      <Card title="Event log">
        {Object.keys(EVENT_LABELS).map((type) => (
          <Stat
            key={type}
            label={EVENT_LABELS[type]}
            value={String(summary.events[type] ?? 0)}
            testId={`event-${type}`}
          />
        ))}
      </Card>
    </div>
  );
}
