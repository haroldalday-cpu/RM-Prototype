import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { normalisePairCode, PAIR_CODE_RE } from "@/lib/live/protocol";
import { ChildView } from "./child-view";

export const metadata: Metadata = { title: "Practice" };
// Pinch zoom stays available (WCAG 1.4.4); touch-action on the view stops double-tap zoom.
export const viewport: Viewport = { themeColor: "#f0f9ff" };

export default function ChildPage({ params }: PageProps<"/child/[pairCode]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-sky-50" />}>
      <ChildRoute params={params} />
    </Suspense>
  );
}

async function ChildRoute({ params }: Pick<PageProps<"/child/[pairCode]">, "params">) {
  const code = normalisePairCode((await params).pairCode);
  if (!PAIR_CODE_RE.test(code)) {
    // For the adult setting up the device: the child never needs to read this.
    return (
      <main
        id="main"
        tabIndex={-1}
        className="focus:outline-none flex min-h-dvh flex-col items-center justify-center gap-4 bg-sky-50 p-6 text-center"
      >
        <p className="text-lg text-zinc-900">That pair code is not valid.</p>
        <Link href="/child" className="text-teal-800 underline">
          Enter the code again
        </Link>
      </main>
    );
  }
  return <ChildView pairCode={code} />;
}
