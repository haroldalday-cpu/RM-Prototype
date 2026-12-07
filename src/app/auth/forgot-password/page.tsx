"use client";

import Link from "next/link";
import { useActionState } from "react";
import { describedBy, Field, FormAlert, inputClass, SubmitButton } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { requestPasswordReset } from "../actions";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(requestPasswordReset, {} as FormState<"email">);
  const error = state.errors?.email;

  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold text-zinc-900">Reset your password</h1>
      <p className="mb-6 text-sm text-zinc-700">
        We will email you a link to choose a new password.
      </p>
      <form action={action} noValidate className="flex flex-col gap-4">
        <Field id="email" label="Email" error={error}>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={state.values?.email}
            className={inputClass}
            {...describedBy("email", { error })}
          />
        </Field>
        <FormAlert error={state.error} success={state.success} />
        <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
        <Link href="/auth/login" className="text-sm text-teal-800 underline">
          Back to sign in
        </Link>
      </form>
    </>
  );
}
