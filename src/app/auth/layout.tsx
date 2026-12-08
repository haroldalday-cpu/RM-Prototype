import Link from "next/link";

export default function AuthLayout({ children }: LayoutProps<"/auth">) {
  return (
    <div className="flex flex-1 flex-col items-center bg-zinc-50 px-4 py-12">
      <Link href="/" className="mb-8 text-lg font-semibold text-zinc-900">
        Articulation Therapy Tool
      </Link>
      <main
        id="main"
        tabIndex={-1}
        className="focus:outline-none w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 shadow-sm sm:p-8"
      >
        {children}
      </main>
    </div>
  );
}
