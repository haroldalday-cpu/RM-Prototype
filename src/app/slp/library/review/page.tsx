import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { stageName } from "@/config/stages";
import { getCurrentSlp } from "@/lib/auth/dal";
import { clipAudioUrl } from "@/lib/content-shared";
import { listRecentDecisions, listReviewQueue } from "@/lib/review";
import { ClipReview } from "./clip-review";

export const metadata: Metadata = { title: "Review clips · Articulation Therapy Tool" };

export default function ReviewPage() {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/slp/library" className="text-sm text-teal-800 underline">
        ← Content library
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">Review mascot clips</h1>
        <p className="mt-1 text-sm text-zinc-700">
          Play each clip with both mascot views. An item is used in sessions only after its clip is
          approved.
        </p>
      </div>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <Queue />
      </Suspense>
    </div>
  );
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });

async function Queue() {
  const slp = await getCurrentSlp();
  if (!slp.canReviewContent) {
    return (
      <p className="text-zinc-800" data-testid="not-reviewer">
        Only content reviewers can approve or reject clips. Ask the team to give your account
        reviewer rights.
      </p>
    );
  }
  const [queue, decisions] = await Promise.all([listReviewQueue(), listRecentDecisions()]);

  return (
    <>
      <section aria-labelledby="queue-heading" className="flex flex-col gap-4">
        <h2 id="queue-heading" className="text-lg font-semibold text-zinc-900">
          Waiting for review ({queue.length})
        </h2>
        {!queue.length ? (
          <p className="text-zinc-700" data-testid="queue-empty">
            No clips are waiting. New clips come from <code>npm run clips:build</code>.
          </p>
        ) : null}
        <ul className="flex flex-col gap-4">
          {queue.map((c) => (
            <li
              key={c.clipId}
              className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-white p-4"
              data-testid="review-clip"
            >
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-mono text-xl font-semibold text-zinc-900">
                  /{c.sound.ipa}/
                </span>
                <span className="text-lg text-zinc-900">“{c.itemText}”</span>
                <span className="text-sm text-zinc-700">
                  Stage {c.stage}, {stageName(c.stage)}
                </span>
                {c.itemIpa ? (
                  <span className="text-sm text-zinc-700">
                    IPA <span className="font-mono">[{c.itemIpa}]</span>
                  </span>
                ) : null}
              </div>
              <details>
                <summary className="cursor-pointer text-sm text-teal-800 underline">SSML</summary>
                <pre className="mt-1 overflow-x-auto rounded bg-zinc-50 p-2 text-xs text-zinc-800">
                  {c.ssml}
                </pre>
              </details>
              <ClipReview
                clip={{
                  clipId: c.clipId,
                  itemId: c.itemId,
                  stage: c.stage,
                  audioUrl: clipAudioUrl(c.audioPath),
                  mouthTrack: c.mouthTrack,
                  tongueViewKey: c.tongueViewKey,
                }}
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="decisions-heading" className="flex flex-col gap-2">
        <h2 id="decisions-heading" className="text-lg font-semibold text-zinc-900">
          Recent decisions
        </h2>
        <table className="w-full max-w-3xl border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-300 text-zinc-700">
              <th scope="col" className="py-1 pr-3 font-medium">
                When
              </th>
              <th scope="col" className="py-1 pr-3 font-medium">
                Item
              </th>
              <th scope="col" className="py-1 pr-3 font-medium">
                Decision
              </th>
              <th scope="col" className="py-1 font-medium">
                Note
              </th>
            </tr>
          </thead>
          <tbody>
            {decisions.map((d) => (
              <tr key={d.id} className="border-b border-zinc-200 text-zinc-900">
                <td className="py-1 pr-3 whitespace-nowrap">{fmt(d.reviewedAt)}</td>
                <td className="py-1 pr-3">
                  {d.soundIpa ? <span className="font-mono">/{d.soundIpa}/ </span> : null}
                  {d.itemText ?? "(item changed)"}
                </td>
                <td className="py-1 pr-3">{d.decision === "approved" ? "Approved" : "Rejected"}</td>
                <td className="py-1">{d.note ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
