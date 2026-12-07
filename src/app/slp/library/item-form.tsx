"use client";

import { useActionState, useState } from "react";
import { describedBy, Field, FormAlert, inputClass, SubmitButton } from "@/components/form";
import { positionRule, stageHasPicture, STAGES, WORD_POSITIONS } from "@/config/stages";
import { pictureUrl } from "@/lib/content-shared";
import type { FormState } from "@/lib/form-state";
import { ITEM_IPA_MAX, ITEM_TEXT_MAX, type ItemFormField } from "@/lib/validation/content";

type Action = (prev: FormState<ItemFormField>, form: FormData) => Promise<FormState<ItemFormField>>;

export type ItemFormInitial = {
  stage: number;
  text?: string;
  ipa?: string | null;
  wordPosition?: string | null;
  active?: boolean;
  picturePath?: string | null;
};

export function ItemForm({
  mode,
  action,
  initial,
}: {
  mode: "create" | "edit";
  action: Action;
  initial: ItemFormInitial;
}) {
  const [state, formAction] = useActionState(action, {} as FormState<ItemFormField>);
  const e = state.errors ?? {};
  const v = state.values;
  const [stage, setStage] = useState(Number(v?.stage ?? initial.stage));
  const rule = positionRule(stage);
  const active = v ? v.active === "on" : (initial.active ?? true);
  const currentPicture = initial.picturePath ? pictureUrl(initial.picturePath) : null;

  return (
    <form action={formAction} noValidate className="flex max-w-xl flex-col gap-5">
      <Field id="stage" label="Stage" error={e.stage}>
        <select
          id="stage"
          name="stage"
          value={stage}
          onChange={(ev) => setStage(Number(ev.target.value))}
          className={inputClass}
          {...describedBy("stage", { error: e.stage })}
        >
          {STAGES.map((s) => (
            <option key={s.stage} value={s.stage}>
              {s.stage}. {s.name}
            </option>
          ))}
        </select>
      </Field>

      <Field
        id="text"
        label="Text"
        hint={
          mode === "edit"
            ? "What the mascot says. Changing it means the item needs a new clip and approval."
            : "What the mascot says, e.g. pa, pig, Pick up the cup."
        }
        error={e.text}
      >
        <input
          id="text"
          name="text"
          required
          maxLength={ITEM_TEXT_MAX}
          defaultValue={v?.text ?? initial.text}
          autoComplete="off"
          className={inputClass}
          {...describedBy("text", { error: e.text, hint: true })}
        />
      </Field>

      <Field
        id="ipa"
        label="Pronunciation in IPA (optional)"
        hint={
          "For the mascot's voice, e.g. pɑ for pa. Without it, stage 1 uses the target sound and other stages read the text. " +
          (mode === "edit" ? "Changing it means the item needs a new clip and approval." : "")
        }
        error={e.ipa}
      >
        <input
          id="ipa"
          name="ipa"
          maxLength={ITEM_IPA_MAX}
          defaultValue={v?.ipa ?? initial.ipa ?? ""}
          autoComplete="off"
          spellCheck={false}
          className={`${inputClass} font-mono`}
          {...describedBy("ipa", { error: e.ipa, hint: true })}
        />
      </Field>

      {rule !== "none" ? (
        <Field
          id="wordPosition"
          label={
            rule === "required"
              ? "Position of the target sound"
              : "Position of the target sound (optional)"
          }
          error={e.wordPosition}
        >
          <select
            id="wordPosition"
            name="wordPosition"
            defaultValue={v?.wordPosition ?? initial.wordPosition ?? ""}
            className={inputClass}
            {...describedBy("wordPosition", { error: e.wordPosition })}
          >
            <option value="">{rule === "required" ? "Choose position" : "Not set"}</option>
            {WORD_POSITIONS.map((p) => (
              <option key={p} value={p}>
                {p[0].toUpperCase() + p.slice(1)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {stageHasPicture(stage) ? (
        <Field
          id="picture"
          label="Picture"
          hint="PNG, JPEG or WebP, up to 2 MB. Shown to the child."
          error={e.picture}
        >
          {currentPicture ? (
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL */}
              <img
                src={currentPicture}
                alt="Current picture"
                className="size-24 rounded border object-contain"
              />
              <label className="flex items-center gap-2 text-sm text-zinc-900">
                <input type="checkbox" name="removePicture" className="size-4 accent-teal-700" />
                Remove picture
              </label>
            </div>
          ) : null}
          <input
            id="picture"
            name="picture"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="text-sm text-zinc-900 file:mr-3 file:rounded-md file:border file:border-zinc-400 file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold"
            {...describedBy("picture", { error: e.picture, hint: true })}
          />
        </Field>
      ) : null}

      <label className="flex items-center gap-3 text-sm text-zinc-900">
        <input
          type="checkbox"
          name="active"
          defaultChecked={active}
          className="size-5 accent-teal-700"
        />
        Active (available for sessions once its clip is approved)
      </label>

      <FormAlert error={state.error} />
      <div>
        <SubmitButton pendingText="Saving…">
          {mode === "create" ? "Add item" : "Save changes"}
        </SubmitButton>
      </div>
    </form>
  );
}
