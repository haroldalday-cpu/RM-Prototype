import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FormAlert } from "@/components/form";
import { buttonClass } from "@/components/styles";
import { getCurrentSlp } from "@/lib/auth/dal";
import { getChild } from "@/lib/children";
import { todayInManila } from "@/lib/validation/child";
import { setChildArchived, updateChild } from "../actions";
import { ChildForm } from "../child-form";

export const metadata: Metadata = { title: "Child profile · Articulation Therapy Tool" };

export default function ChildPage(props: PageProps<"/slp/children/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/slp/children" className="text-sm text-teal-800 underline">
        ← Children
      </Link>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <ChildProfile {...props} />
      </Suspense>
    </div>
  );
}

async function ChildProfile({ params, searchParams }: PageProps<"/slp/children/[id]">) {
  await getCurrentSlp();
  const { id } = await params;
  const saved = (await searchParams).saved === "1";
  const child = await getChild(id);
  if (!child) notFound();

  const archived = child.archived_at !== null;
  const archive = setChildArchived.bind(null, child.id, !archived);

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="font-mono text-2xl font-semibold text-zinc-900">{child.alias_code}</h1>
        {archived ? (
          <span className="rounded bg-zinc-200 px-2 py-0.5 text-sm text-zinc-800">Archived</span>
        ) : null}
      </div>
      {saved ? <FormAlert success="Child profile created." /> : null}
      <div className="flex flex-wrap gap-3">
        {!archived ? (
          <Link href={`/slp/sessions/new?child=${child.id}`} className={buttonClass("primary")}>
            Start session
          </Link>
        ) : null}
        <Link href={`/slp/children/${child.id}/progress`} className={buttonClass("secondary")}>
          Progress
        </Link>
      </div>
      <p className="text-sm text-zinc-700">
        Consent on file and inclusion criteria confirmed when the profile was created.
      </p>

      <ChildForm
        mode="edit"
        action={updateChild.bind(null, child.id)}
        initial={{
          aliasCode: child.alias_code,
          ageYears: child.age_years,
          repairDate: child.repair_date,
          notes: child.notes,
        }}
        today={todayInManila()}
      />

      <section className="flex flex-col gap-2 border-t border-zinc-200 pt-6">
        <h2 className="text-lg font-semibold text-zinc-900">{archived ? "Restore" : "Archive"}</h2>
        <p className="text-sm text-zinc-700">
          {archived
            ? "Restore this child to the active list."
            : "Archiving hides this child from the active list. Their sessions and data are kept."}
        </p>
        <form action={archive}>
          <button type="submit" className={buttonClass(archived ? "secondary" : "danger")}>
            {archived ? "Restore child" : "Archive child"}
          </button>
        </form>
      </section>
    </>
  );
}
