import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonClass } from "@/components/styles";
import { isStage, stageHasPicture, STAGES } from "@/config/stages";
import { getCurrentSlp } from "@/lib/auth/dal";
import { getSound, listItems } from "@/lib/content";
import { pictureUrl } from "@/lib/content-shared";
import { StatusBadge } from "../status-badge";

export const metadata: Metadata = { title: "Target sound · Articulation Therapy Tool" };

export default function SoundPage(props: PageProps<"/slp/library/[soundId]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/slp/library" className="text-sm text-teal-800 underline">
        ← Content library
      </Link>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <SoundDetail {...props} />
      </Suspense>
    </div>
  );
}

async function SoundDetail({ params, searchParams }: PageProps<"/slp/library/[soundId]">) {
  await getCurrentSlp();
  const { soundId } = await params;
  const stageParam = Number((await searchParams).stage ?? 1);
  const stage = isStage(stageParam) ? stageParam : 1;

  const sound = await getSound(soundId);
  if (!sound) notFound();
  const items = (await listItems({ soundId })).filter((i) => i.stage === stage);
  const showPicture = stageHasPicture(stage);
  const showPosition = stage >= 3;

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">
            <span className="font-mono">/{sound.ipa}/</span> {sound.label}
          </h1>
          {sound.description ? (
            <p className="mt-1 text-sm text-zinc-700">{sound.description}</p>
          ) : null}
        </div>
        <Link
          href={`/slp/library/${sound.id}/new?stage=${stage}`}
          className={buttonClass("primary")}
        >
          Add item
        </Link>
      </div>

      <nav aria-label="Stages" className="flex flex-wrap gap-2">
        {STAGES.map((s) => {
          const current = s.stage === stage;
          return (
            <Link
              key={s.stage}
              href={`/slp/library/${sound.id}?stage=${s.stage}`}
              aria-current={current ? "page" : undefined}
              className={
                current
                  ? "rounded-md bg-teal-800 px-3 py-2 text-sm font-semibold text-white"
                  : "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 hover:bg-zinc-100"
              }
            >
              {s.stage}. {s.name}
            </Link>
          );
        })}
      </nav>

      {items.length === 0 ? (
        <p className="rounded-md border border-dashed border-zinc-300 p-6 text-zinc-700">
          No items at this stage yet.
        </p>
      ) : (
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-300 text-zinc-700">
              <th scope="col" className="py-2 pr-4 font-medium">
                Text
              </th>
              {showPosition ? (
                <th scope="col" className="py-2 pr-4 font-medium">
                  Position
                </th>
              ) : null}
              {showPicture ? (
                <th scope="col" className="py-2 pr-4 font-medium">
                  Picture
                </th>
              ) : null}
              <th scope="col" className="py-2 pr-4 font-medium">
                Status
              </th>
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const pic = item.picture_path ? pictureUrl(item.picture_path) : null;
              return (
                <tr key={item.id} className="border-b border-zinc-200">
                  <td className="py-3 pr-4 font-medium text-zinc-900">{item.text}</td>
                  {showPosition ? (
                    <td className="py-3 pr-4 text-zinc-900">{item.word_position ?? "—"}</td>
                  ) : null}
                  {showPicture ? (
                    <td className="py-3 pr-4">
                      {pic ? (
                        /* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL */
                        <img
                          src={pic}
                          alt={item.text}
                          className="size-12 rounded border object-contain"
                        />
                      ) : (
                        <span className="text-zinc-600">No picture</span>
                      )}
                    </td>
                  ) : null}
                  <td className="py-3 pr-4">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="py-3 text-right">
                    <Link
                      href={`/slp/library/items/${item.id}`}
                      className="text-teal-800 underline"
                      aria-label={`Edit ${item.text}`}
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
