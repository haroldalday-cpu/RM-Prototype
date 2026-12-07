"use client";

import { useActionState } from "react";
import {
  CheckboxField,
  describedBy,
  Field,
  FormAlert,
  inputClass,
  SubmitButton,
} from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { CHILD_AGE_MAX, CHILD_AGE_MIN, NOTES_MAX, type ChildField } from "@/lib/validation/child";

type Action = (prev: FormState<ChildField>, form: FormData) => Promise<FormState<ChildField>>;

export const INCLUSION_TEXT =
  "Child meets the inclusion criteria: aged 3 to 7 with repaired cleft lip and palate, and no " +
  "co-occurring neurodevelopmental condition or resonance disorder needing surgical or prosthetic management.";

const AGES = Array.from({ length: CHILD_AGE_MAX - CHILD_AGE_MIN + 1 }, (_, i) => CHILD_AGE_MIN + i);

export function ChildForm({
  mode,
  action,
  initial,
  today,
}: {
  mode: "create" | "edit";
  action: Action;
  initial: {
    aliasCode: string;
    ageYears?: number;
    repairDate?: string | null;
    notes?: string | null;
  };
  today: string;
}) {
  const [state, formAction] = useActionState(action, {} as FormState<ChildField>);
  const e = state.errors ?? {};
  const v = {
    aliasCode: state.values?.aliasCode ?? initial.aliasCode,
    ageYears: state.values?.ageYears ?? (initial.ageYears?.toString() || ""),
    repairDate: state.values?.repairDate ?? initial.repairDate ?? "",
    notes: state.values?.notes ?? initial.notes ?? "",
  };

  return (
    <form action={formAction} noValidate className="flex max-w-xl flex-col gap-5">
      {mode === "create" ? (
        <Field
          id="aliasCode"
          label="Alias code"
          hint="Suggested automatically. Never use the child's real name."
          error={e.aliasCode}
        >
          <input
            id="aliasCode"
            name="aliasCode"
            required
            defaultValue={v.aliasCode}
            autoComplete="off"
            className={`${inputClass} font-mono`}
            {...describedBy("aliasCode", { error: e.aliasCode, hint: true })}
          />
        </Field>
      ) : null}

      <Field id="ageYears" label="Age (years)" error={e.ageYears}>
        <select
          id="ageYears"
          name="ageYears"
          required
          defaultValue={v.ageYears}
          className={inputClass}
          {...describedBy("ageYears", { error: e.ageYears })}
        >
          <option value="" disabled>
            Choose age
          </option>
          {AGES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </Field>

      <Field id="repairDate" label="Repair date (optional)" error={e.repairDate}>
        <input
          id="repairDate"
          name="repairDate"
          type="date"
          max={today}
          defaultValue={v.repairDate}
          className={inputClass}
          {...describedBy("repairDate", { error: e.repairDate })}
        />
      </Field>

      <Field
        id="notes"
        label="Notes (optional)"
        hint="Clinical notes only. Do not include names, addresses or other identifying details."
        error={e.notes}
      >
        <textarea
          id="notes"
          name="notes"
          rows={4}
          maxLength={NOTES_MAX}
          defaultValue={v.notes}
          className={inputClass}
          {...describedBy("notes", { error: e.notes, hint: true })}
        />
      </Field>

      {mode === "create" ? (
        <fieldset className="flex flex-col gap-3 rounded-md border border-zinc-300 p-4">
          <legend className="px-1 text-sm font-medium text-zinc-900">Required confirmations</legend>
          <CheckboxField
            id="consentOnFile"
            name="consentOnFile"
            label="Parent/guardian consent on file"
            error={e.consentOnFile}
            defaultChecked={state.values?.consentOnFile === "on"}
          />
          <CheckboxField
            id="exclusionConfirmed"
            name="exclusionConfirmed"
            label={INCLUSION_TEXT}
            error={e.exclusionConfirmed}
            defaultChecked={state.values?.exclusionConfirmed === "on"}
          />
        </fieldset>
      ) : null}

      <FormAlert error={state.error} success={state.success} />
      <div>
        <SubmitButton pendingText="Saving…">
          {mode === "create" ? "Create profile" : "Save changes"}
        </SubmitButton>
      </div>
    </form>
  );
}
