import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/auth/actions";
import { buttonClass } from "@/components/styles";
import { getCurrentSlp } from "@/lib/auth/dal";

export default function SlpLayout({ children }: LayoutProps<"/slp">) {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 print:bg-white">
      <header className="border-b border-zinc-200 bg-white print:hidden">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-6">
            <Link href="/slp/children" className="font-semibold text-zinc-900">
              Articulation Therapy Tool
            </Link>
            <nav aria-label="Main" className="flex gap-4 text-sm">
              <Link
                href="/slp/children"
                className="text-teal-800 underline-offset-4 hover:underline"
              >
                Children
              </Link>
              <Link
                href="/slp/sessions"
                className="text-teal-800 underline-offset-4 hover:underline"
              >
                Sessions
              </Link>
              <Link
                href="/slp/library"
                className="text-teal-800 underline-offset-4 hover:underline"
              >
                Content library
              </Link>
              <Link
                href="/slp/research"
                className="text-teal-800 underline-offset-4 hover:underline"
              >
                Research data
              </Link>
            </nav>
          </div>
          <Suspense fallback={null}>
            <AccountMenu />
          </Suspense>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="focus:outline-none mx-auto w-full max-w-5xl flex-1 px-6 py-8 print:max-w-none print:p-0"
      >
        {children}
      </main>
    </div>
  );
}

async function AccountMenu() {
  const slp = await getCurrentSlp();
  return (
    <div className="flex items-center gap-4 text-sm">
      <span className="text-zinc-700">{slp.fullName}</span>
      <form action={signOut}>
        <button type="submit" className={buttonClass("secondary")}>
          Sign out
        </button>
      </form>
    </div>
  );
}
