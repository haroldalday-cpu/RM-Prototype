import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { STAGES } from "@/config/stages";
import { getCurrentSlp } from "@/lib/auth/dal";
import { listItems, listSounds } from "@/lib/content";
import { summarise } from "@/lib/content-shared";
import { buttonClass } from "@/components/styles";
import { listReviewQueue } from "@/lib/review";

export const metadata: Metadata = { title: "Content library · Articulation Therapy Tool" };

export default function LibraryPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">Content library</h1>
        <p className="mt-1 text-sm text-zinc-700">
          Target sounds and practice items by stage. Only items marked Ready can be used in a
          session.
        </p>
      </div>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <SoundList />
      </Suspense>
    </div>
  );
}

async function SoundList() {
  const slp = await getCurrentSlp();
  const [sounds, items, queue] = await Promise.all([
    listSounds(),
    listItems(),
    slp.canReviewContent ? listReviewQueue() : Promise.resolve(null),
  ]);

  return (
    <>
      {queue ? (
        <p>
          <Link href="/slp/library/review" className={buttonClass("secondary")}>
            Review clips ({queue.length} waiting)
          </Link>
        </p>
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sounds.map((sound) => {
          const counts = summarise(items.filter((i) => i.target_sound_id === sound.id));
          return (
            <li key={sound.id} className="rounded-lg border border-zinc-200 bg-white p-4">
              <Link href={`/slp/library/${sound.id}`} className="group flex flex-col gap-2">
                <span className="font-mono text-2xl font-semibold text-zinc-900">
                  /{sound.ipa}/
                </span>
                <span className="text-teal-800 underline-offset-4 group-hover:underline">
                  {sound.label}
                </span>
              </Link>
              {sound.is_placeholder ? (
                <p className="mt-2 text-xs text-amber-900">
                  Placeholder until SLP consultant confirms
                </p>
              ) : null}
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                {STAGES.map((s) => {
                  const c = counts[s.stage] ?? { ready: 0, pending: 0, inactive: 0 };
                  return (
                    <div key={s.stage} className="flex justify-between gap-2">
                      <dt className="text-zinc-700">{s.short}</dt>
                      <dd className="text-zinc-900">
                        {c.ready} ready
                        {c.pending ? (
                          <span className="text-amber-900"> · {c.pending} pending</span>
                        ) : null}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </li>
          );
        })}
      </ul>
    </>
  );
}
