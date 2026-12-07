import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isStage } from "@/config/stages";
import { getCurrentSlp } from "@/lib/auth/dal";
import { getSound } from "@/lib/content";
import { createItem } from "../../actions";
import { ItemForm } from "../../item-form";

export const metadata: Metadata = { title: "Add item · Articulation Therapy Tool" };

export default function NewItemPage(props: PageProps<"/slp/library/[soundId]/new">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <NewItem {...props} />
      </Suspense>
    </div>
  );
}

async function NewItem({ params, searchParams }: PageProps<"/slp/library/[soundId]/new">) {
  await getCurrentSlp();
  const { soundId } = await params;
  const stageParam = Number((await searchParams).stage ?? 1);
  const sound = await getSound(soundId);
  if (!sound) notFound();

  return (
    <>
      <Link href={`/slp/library/${sound.id}`} className="text-sm text-teal-800 underline">
        ← /{sound.ipa}/ {sound.label}
      </Link>
      <h1 className="text-2xl font-semibold text-zinc-900">
        Add item for <span className="font-mono">/{sound.ipa}/</span>
      </h1>
      <p className="text-sm text-zinc-700">
        New items show &ldquo;Clip pending approval&rdquo; until their mascot clip is generated and
        approved by a content reviewer. Until then they cannot be used in a session.
      </p>
      <ItemForm
        mode="create"
        action={createItem.bind(null, sound.id)}
        initial={{ stage: isStage(stageParam) ? stageParam : 1 }}
      />
    </>
  );
}
