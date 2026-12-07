import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/styles";
import { getCurrentSlp } from "@/lib/auth/dal";
import { listSessions } from "@/lib/sessions";

export const metadata: Metadata = { title: "Sessions · Articulation Therapy Tool" };

const STATUS: Record<string, string> = { setup: "Not started", live: "Live", ended: "Ended" };

export default function SessionsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900">Sessions</h1>
        <Link href="/slp/sessions/new" className={buttonClass("primary")}>
          New session
        </Link>
      </div>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <SessionList />
      </Suspense>
    </div>
  );
}

async function SessionList() {
  await getCurrentSlp();
  const sessions = await listSessions();
  if (!sessions.length) {
    return (
      <p className="rounded-md border border-dashed border-zinc-300 p-6 text-zinc-700">
        No sessions yet.
      </p>
    );
  }
  return (
    <table className="w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-zinc-300 text-zinc-700">
          {["Date", "Child", "Sound", "Trials", "Status"].map((h) => (
            <th key={h} scope="col" className="py-2 pr-4 font-medium">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sessions.map((s) => (
          <tr key={s.id} className="border-b border-zinc-200">
            <td className="py-3 pr-4">
              <Link href={`/slp/sessions/${s.id}`} className="text-teal-800 underline">
                {new Date(s.started_at ?? s.created_at).toLocaleString("en-PH", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </Link>
            </td>
            <td className="py-3 pr-4 font-mono text-zinc-900">{s.alias_code}</td>
            <td className="py-3 pr-4 font-mono text-zinc-900">/{s.sound_ipa}/</td>
            <td className="py-3 pr-4 text-zinc-900">{s.trial_count}</td>
            <td className="py-3 pr-4 text-zinc-900">{STATUS[s.status]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
