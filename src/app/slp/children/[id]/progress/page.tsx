import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSlp } from "@/lib/auth/dal";
import { dateInManila } from "@/lib/report/template";
import { getChild } from "@/lib/children";
import { listSounds } from "@/lib/content";
import { isStale, latestPredictions, loadSeries } from "@/lib/progress";
import { PredictionPanel } from "./prediction-panel";
import { ProgressChart } from "./progress-chart";

export const metadata: Metadata = { title: "Progress · Articulation Therapy Tool" };

export default function ProgressPage({ params }: PageProps<"/slp/children/[id]/progress">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <Progress params={params} />
      </Suspense>
    </div>
  );
}

async function Progress({ params }: Pick<PageProps<"/slp/children/[id]/progress">, "params">) {
  await getCurrentSlp();
  const { id } = await params;
  const child = await getChild(id);
  if (!child) notFound();

  const [series, predictions, sounds] = await Promise.all([
    loadSeries({ childId: child.id }),
    latestPredictions(child.id),
    listSounds(),
  ]);
  const soundById = new Map(sounds.map((s) => [s.id, s]));
  const order = new Map(sounds.map((s, i) => [s.id, i]));
  const shown = series
    .filter((s) => s.points.length > 0)
    .sort((a, b) => (order.get(a.soundId) ?? 0) - (order.get(b.soundId) ?? 0));

  return (
    <>
      <Link href={`/slp/children/${child.id}`} className="text-sm text-teal-800 underline">
        ← {child.alias_code}
      </Link>
      <h1 className="text-2xl font-semibold text-zinc-900">
        Progress · <span className="font-mono">{child.alias_code}</span>
      </h1>
      {!shown.length ? <p className="text-zinc-700">No ended sessions with ratings yet.</p> : null}
      {shown.map((s) => {
        const sound = soundById.get(s.soundId);
        const prediction = predictions.find((p) => p.target_sound_id === s.soundId);
        return (
          <section
            key={s.soundId}
            aria-labelledby={`sound-${s.soundId}`}
            className="flex flex-col gap-3 border-t border-zinc-200 pt-4"
            data-testid="progress-sound"
          >
            <h2 id={`sound-${s.soundId}`} className="text-lg font-semibold text-zinc-900">
              <span className="font-mono">/{sound?.ipa ?? "?"}/</span>{" "}
              <span className="text-base font-normal text-zinc-700">{sound?.label}</span>
            </h2>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <ProgressChart
                soundIpa={sound?.ipa ?? "?"}
                points={s.points.map((p) => ({
                  number: p.number,
                  date: dateInManila(p.startedAt),
                  percentCorrect: p.percentCorrect,
                  byStage: p.byStage,
                }))}
              />
              <PredictionPanel
                childId={child.id}
                soundId={s.soundId}
                sessions={s.points.length}
                stale={isStale(s, prediction)}
                prediction={
                  prediction
                    ? {
                        ...prediction,
                        trend_slope:
                          prediction.trend_slope === null ? null : Number(prediction.trend_slope),
                        predicted_next:
                          prediction.predicted_next === null
                            ? null
                            : Number(prediction.predicted_next),
                      }
                    : null
                }
              />
            </div>
          </section>
        );
      })}
    </>
  );
}
