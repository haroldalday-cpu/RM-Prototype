import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FormAlert } from "@/components/form";
import { stageName } from "@/config/stages";
import { getCurrentSlp } from "@/lib/auth/dal";
import { getItem, getSound } from "@/lib/content";
import { updateItem } from "../../actions";
import { ItemForm } from "../../item-form";
import { StatusBadge } from "../../status-badge";

export const metadata: Metadata = { title: "Edit item · Articulation Therapy Tool" };

const NOTICES: Record<string, { success?: string; error?: string }> = {
  created: { success: "Item added. Its clip is pending approval." },
  "created-no-picture": {
    error: "Item added, but the picture could not be uploaded. Try adding it again below.",
  },
  saved: { success: "Changes saved." },
  "text-changed": {
    success:
      "Changes saved. The text or pronunciation changed, so this item needs a new clip and approval before it can be used in a session.",
  },
};

export default function ItemPage(props: PageProps<"/slp/library/items/[itemId]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <EditItem {...props} />
      </Suspense>
    </div>
  );
}

async function EditItem({ params, searchParams }: PageProps<"/slp/library/items/[itemId]">) {
  await getCurrentSlp();
  const { itemId } = await params;
  const notice = NOTICES[String((await searchParams).notice ?? "")];
  const item = await getItem(itemId);
  if (!item) notFound();
  const sound = await getSound(item.target_sound_id);
  if (!sound) notFound();

  return (
    <>
      <Link
        href={`/slp/library/${sound.id}?stage=${item.stage}`}
        className="text-sm text-teal-800 underline"
      >
        ← /{sound.ipa}/ {stageName(item.stage)}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-zinc-900">{item.text}</h1>
        <StatusBadge status={item.status} />
      </div>
      {notice ? <FormAlert {...notice} /> : null}
      <ItemForm
        mode="edit"
        action={updateItem.bind(null, item.id)}
        initial={{
          stage: item.stage,
          text: item.text,
          ipa: item.ipa,
          wordPosition: item.word_position,
          active: item.active,
          picturePath: item.picture_path,
        }}
      />
    </>
  );
}
