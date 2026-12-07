import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/styles";
import { getCurrentSlp } from "@/lib/auth/dal";
import { listChildren } from "@/lib/children";
import { listSounds } from "@/lib/content";
import { getCurrentStage, listSessionItems } from "@/lib/sessions";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "New session · Articulation Therapy Tool" };

export default function NewSessionPage(props: PageProps<"/slp/sessions/new">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/slp/sessions" className="text-sm text-teal-800 underline">
        ← Sessions
      </Link>
      <h1 className="text-2xl font-semibold text-zinc-900">New session</h1>
      <Suspense fallback={<p className="text-zinc-700">Loading…</p>}>
        <Setup {...props} />
      </Suspense>
    </div>
  );
}

async function Setup({ searchParams }: PageProps<"/slp/sessions/new">) {
  await getCurrentSlp();
  const sp = await searchParams;
  const childId = typeof sp.child === "string" ? sp.child : "";
  const soundId = typeof sp.sound === "string" ? sp.sound : "";
  const [children, sounds] = await Promise.all([listChildren({ archived: false }), listSounds()]);
  const child = children.find((c) => c.id === childId);
  const sound = sounds.find((s) => s.id === soundId);

  if (!children.length) {
    return (
      <p className="text-zinc-700">
        Add a child first.{" "}
        <Link href="/slp/children/new" className="text-teal-800 underline">
          Add child
        </Link>
      </p>
    );
  }

  // Step 1: child and sound (a plain GET form, so the defaults below load on the server).
  const step1 = (
    <form method="get" className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor="child" className="text-sm font-medium text-zinc-900">
          Child
        </label>
        <select
          id="child"
          name="child"
          defaultValue={child?.id ?? ""}
          required
          className={inputClass}
        >
          <option value="" disabled>
            Choose child
          </option>
          {children.map((c) => (
            <option key={c.id} value={c.id}>
              {c.alias_code} (age {c.age_years})
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="sound" className="text-sm font-medium text-zinc-900">
          Target sound
        </label>
        <select
          id="sound"
          name="sound"
          defaultValue={sound?.id ?? ""}
          required
          className={inputClass}
        >
          <option value="" disabled>
            Choose sound
          </option>
          {sounds.map((s) => (
            <option key={s.id} value={s.id}>
              /{s.ipa}/ {s.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <button type="submit" className={buttonClass(child && sound ? "secondary" : "primary")}>
          {child && sound ? "Change" : "Continue"}
        </button>
      </div>
    </form>
  );

  if (!child || !sound) return step1;

  const [defaultStage, items] = await Promise.all([
    getCurrentStage(child.id, sound.id),
    listSessionItems(sound.id),
  ]);

  return (
    <div className="flex flex-col gap-8">
      {step1}
      <section className="flex flex-col gap-4 border-t border-zinc-200 pt-6">
        <h2 className="text-lg font-semibold text-zinc-900">
          <span className="font-mono">{child.alias_code}</span> ·{" "}
          <span className="font-mono">/{sound.ipa}/</span>
        </h2>
        <SetupForm
          childId={child.id}
          soundId={sound.id}
          defaultStage={defaultStage}
          items={items.map(({ id, stage, text, word_position }) => ({
            id,
            stage,
            text,
            word_position,
          }))}
        />
      </section>
    </div>
  );
}
