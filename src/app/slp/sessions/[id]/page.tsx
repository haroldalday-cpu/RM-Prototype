import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSlp } from "@/lib/auth/dal";
import { getChild } from "@/lib/children";
import { getSound } from "@/lib/content";
import { getReport } from "@/lib/reports";
import { getSession, listSessionItems, listTrials } from "@/lib/sessions";
import { LiveSession } from "./live-session";
import { SessionSummary } from "./session-summary";

export const metadata: Metadata = { title: "Session · Articulation Therapy Tool" };

export default function SessionPage({ params }: PageProps<"/slp/sessions/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/slp/sessions" className="text-sm text-teal-800 underline">
        ← Sessions
      </Link>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <SessionLoader params={params} />
      </Suspense>
    </div>
  );
}

async function SessionLoader({ params }: Pick<PageProps<"/slp/sessions/[id]">, "params">) {
  const slp = await getCurrentSlp();
  const { id } = await params;
  const session = await getSession(id);
  if (!session) notFound();

  const [child, sound, items, trials] = await Promise.all([
    getChild(session.child_id),
    getSound(session.target_sound_id),
    listSessionItems(session.target_sound_id),
    listTrials(session.id),
  ]);
  if (!child || !sound) notFound();

  if (session.status === "ended") {
    const report = await getReport(session.id);
    return (
      <SessionSummary
        childAlias={child.alias_code}
        childId={child.id}
        sound={sound}
        session={session}
        trials={trials}
        itemText={new Map(items.map((i) => [i.id, i.text]))}
        report={report}
      />
    );
  }

  return (
    <LiveSession
      session={{
        id: session.id,
        pairCode: session.pair_code,
        status: session.status,
        currentStage: session.current_stage ?? 1,
        currentItemId: session.current_item_id,
        remarks: session.remarks ?? "",
        plannedItemIds: session.planned_item_ids,
      }}
      childId={child.id}
      childAlias={child.alias_code}
      sound={{ id: sound.id, ipa: sound.ipa, label: sound.label }}
      slpId={slp.id}
      items={items}
      trials={trials}
    />
  );
}
