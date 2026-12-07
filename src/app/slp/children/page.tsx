import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/styles";
import { getCurrentSlp } from "@/lib/auth/dal";
import { listChildren } from "@/lib/children";
import { ChildTable } from "./child-table";

export const metadata: Metadata = { title: "Children · Articulation Therapy Tool" };

export default function ChildrenPage({ searchParams }: PageProps<"/slp/children">) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900">Children</h1>
        <Link href="/slp/children/new" className={buttonClass("primary")}>
          Add child
        </Link>
      </div>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <ChildrenList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ChildrenList({ searchParams }: Pick<PageProps<"/slp/children">, "searchParams">) {
  await getCurrentSlp();
  const archived = (await searchParams).show === "archived";
  const items = await listChildren({ archived });

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Filter children" className="flex gap-4 text-sm">
        <Link
          href="/slp/children"
          aria-current={!archived ? "page" : undefined}
          className={!archived ? "font-semibold text-zinc-900" : "text-teal-800 underline"}
        >
          Active
        </Link>
        <Link
          href="/slp/children?show=archived"
          aria-current={archived ? "page" : undefined}
          className={archived ? "font-semibold text-zinc-900" : "text-teal-800 underline"}
        >
          Archived
        </Link>
      </nav>
      <ChildTable
        items={items}
        emptyText={
          archived ? "No archived children." : "No children yet. Add a child to get started."
        }
      />
    </div>
  );
}
