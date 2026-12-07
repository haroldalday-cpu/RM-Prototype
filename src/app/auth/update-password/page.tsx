"use client";

import { useActionState } from "react";
import { describedBy, Field, FormAlert, inputClass, SubmitButton } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { PASSWORD_MIN } from "@/lib/validation/common";
import type { NewPasswordField } from "@/lib/validation/auth";
import { updatePassword } from "../actions";

export default function UpdatePasswordPage() {
  const [state, action] = useActionState(updatePassword, {} as FormState<NewPasswordField>);
  const e = state.errors ?? {};

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold text-zinc-900">Choose a new password</h1>
      <form action={action} noValidate className="flex flex-col gap-4">
        <Field
          id="password"
          label="New password"
          hint={`At least ${PASSWORD_MIN} characters.`}
          error={e.password}
        >
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN}
            className={inputClass}
            {...describedBy("password", { error: e.password, hint: true })}
          />
        </Field>
        <Field id="confirmPassword" label="Confirm new password" error={e.confirmPassword}>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            className={inputClass}
            {...describedBy("confirmPassword", { error: e.confirmPassword })}
          />
        </Field>
        <FormAlert error={state.error} />
        <SubmitButton pendingText="Saving…">Save password</SubmitButton>
      </form>
    </>
  );
}
