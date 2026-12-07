"use client";

import { useActionState, useState } from "react";
import { FormAlert, inputClass, SubmitButton } from "@/components/form";
import { stageName, STAGES } from "@/config/stages";
import type { FormState } from "@/lib/form-state";
import type { SessionSetupField } from "@/lib/validation/session";
import { createSession } from "../actions";

export type SetupItem = { id: string; stage: number; text: string; word_position: string | null };

/** Step 2 of setup: starting stage and item list for the chosen child and sound. */
export function SetupForm({
  childId,
  soundId,
  defaultStage,
  items,
}: {
  childId: string;
  soundId: string;
  defaultStage: number;
  items: SetupItem[];
}) {
  const [state, action] = useActionState(createSession, {} as FormState<SessionSetupField>);
  const [stage, setStage] = useState(defaultStage);
  const atStage = items.filter((i) => i.stage === stage);
  const e = state.errors ?? {};

  return (
    <form action={action} className="flex max-w-xl flex-col gap-5">
      <input type="hidden" name="childId" value={childId} />
      <input type="hidden" name="soundId" value={soundId} />

      <div className="flex flex-col gap-1">
        <label htmlFor="stage" className="text-sm font-medium text-zinc-900">
          Starting stage
        </label>
        <p id="stage-hint" className="text-sm text-zinc-600">
          Defaults to the child&rsquo;s current stage for this sound (stage {defaultStage}).
        </p>
        <select
          id="stage"
          name="stage"
          value={stage}
          onChange={(ev) => setStage(Number(ev.target.value))}
          className={inputClass}
          aria-describedby="stage-hint"
        >
          {STAGES.map((s) => (
            <option key={s.stage} value={s.stage}>
              {s.stage}. {s.name}
            </option>
          ))}
        </select>
      </div>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={e.itemIds ? "items-error" : undefined}
      >
        <legend className="text-sm font-medium text-zinc-900">Items for {stageName(stage)}</legend>
        {atStage.length === 0 ? (
          <p className="text-sm text-amber-900">
            No items are ready at this stage. Items with a clip pending approval cannot be used.
          </p>
        ) : (
          <ul key={stage} className="grid gap-1 sm:grid-cols-2">
            {atStage.map((item) => (
              <li key={item.id}>
                <label className="flex items-center gap-2 text-sm text-zinc-900">
                  <input
                    type="checkbox"
                    name="itemIds"
                    value={item.id}
                    defaultChecked
                    className="size-4 accent-teal-700"
                  />
                  {item.text}
                  {item.word_position ? (
                    <span className="text-zinc-600">({item.word_position})</span>
                  ) : null}
                </label>
              </li>
            ))}
          </ul>
        )}
        {e.itemIds ? (
          <p id="items-error" className="text-sm text-red-700">
            {e.itemIds}
          </p>
        ) : null}
      </fieldset>

      <FormAlert error={state.error} />
      <div>
        <SubmitButton pendingText="Creating…">Create session</SubmitButton>
      </div>
    </form>
  );
}
