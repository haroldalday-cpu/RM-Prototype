"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { normalisePairCode, PAIR_CODE_RE } from "@/lib/live/protocol";

/**
 * Pair a child device by typing the code shown on the SLP device (PRD section 6).
 * For the adult: the child does not use this screen.
 */
export default function PairPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);

  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none flex min-h-dvh flex-col items-center justify-center gap-6 bg-sky-50 p-6"
    >
      <h1 className="text-2xl font-semibold text-zinc-900">Pair this device</h1>
      <form
        className="flex flex-col items-center gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const c = normalisePairCode(code);
          if (!PAIR_CODE_RE.test(c)) return setError(true);
          router.push(`/child/${c}`);
        }}
      >
        <label htmlFor="code" className="text-zinc-800">
          Enter the 6-character code from the SLP device
        </label>
        <input
          id="code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setError(false);
          }}
          maxLength={8}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={error || undefined}
          aria-describedby={error ? "code-error" : undefined}
          className="w-64 rounded-xl border-2 border-zinc-400 bg-white px-4 py-4 text-center font-mono text-3xl tracking-widest text-zinc-900 uppercase focus:border-teal-700 focus:outline-none"
        />
        {error ? (
          <p id="code-error" className="text-red-700">
            Codes are 6 letters and digits, like K7MP2Q.
          </p>
        ) : null}
        <button
          type="submit"
          className="min-h-16 min-w-48 rounded-xl bg-teal-800 px-6 text-xl font-semibold text-white hover:bg-teal-900"
        >
          Join
        </button>
      </form>
    </main>
  );
}
