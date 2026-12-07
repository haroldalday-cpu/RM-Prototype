export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold text-zinc-900">Articulation Therapy Tool</h1>
      <p className="text-lg text-zinc-700">
        Supports speech-language pathologists during articulation therapy for children aged 3 to 7
        with repaired cleft lip and palate. AI assists, the SLP decides.
      </p>
      <p className="text-sm text-zinc-600">
        Prototype. SLP sign-in and the child practice view arrive in later milestones.
      </p>
    </main>
  );
}
