import Link from "next/link";

export default function Home() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-16"
    >
      <h1 className="text-3xl font-semibold text-zinc-900">Articulation Therapy Tool</h1>
      <p className="text-lg text-zinc-700">
        Supports speech-language pathologists during articulation therapy for children aged 3 to 7
        with repaired cleft lip and palate. AI assists, the SLP decides.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/auth/login"
          className="inline-flex min-h-10 items-center rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900"
        >
          Sign in
        </Link>
        <Link
          href="/auth/sign-up"
          className="inline-flex min-h-10 items-center rounded-md border border-zinc-400 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-100"
        >
          Create an SLP account
        </Link>
      </div>
    </main>
  );
}
