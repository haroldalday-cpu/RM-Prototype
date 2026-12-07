import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCurrentSlp } from "@/lib/auth/dal";
import { suggestAliasCode } from "@/lib/children";
import { todayInManila } from "@/lib/validation/child";
import { createChild } from "../actions";
import { ChildForm } from "../child-form";

export const metadata: Metadata = { title: "Add child · Articulation Therapy Tool" };

export default function NewChildPage() {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/slp/children" className="text-sm text-teal-800 underline">
        ← Children
      </Link>
      <h1 className="text-2xl font-semibold text-zinc-900">Add child</h1>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <NewChildForm />
      </Suspense>
    </div>
  );
}

async function NewChildForm() {
  await getCurrentSlp();
  const aliasCode = await suggestAliasCode();
  return (
    <ChildForm mode="create" action={createChild} initial={{ aliasCode }} today={todayInManila()} />
  );
}
