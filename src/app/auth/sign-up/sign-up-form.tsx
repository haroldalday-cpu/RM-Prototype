"use client";

import Link from "next/link";
import { useActionState } from "react";
import { describedBy, Field, FormAlert, inputClass, SubmitButton } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { PASSWORD_MIN } from "@/lib/validation/common";
import type { SignUpField } from "@/lib/validation/auth";
import { signUp } from "../actions";

export function SignUpForm() {
  const [state, action] = useActionState(signUp, {} as FormState<SignUpField>);
  const e = state.errors ?? {};
  const v = state.values ?? {};

  if (state.success) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert success={state.success} />
        <Link href="/auth/login" className="text-sm text-teal-800 underline">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <Field id="fullName" label="Full name" error={e.fullName}>
        <input
          id="fullName"
          name="fullName"
          autoComplete="name"
          required
          defaultValue={v.fullName}
          className={inputClass}
          {...describedBy("fullName", { error: e.fullName })}
        />
      </Field>
      <Field id="email" label="Email" error={e.email}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={v.email}
          className={inputClass}
          {...describedBy("email", { error: e.email })}
        />
      </Field>
      <Field
        id="password"
        label="Password"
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
      <Field id="licenseNo" label="PRC license number" error={e.licenseNo}>
        <input
          id="licenseNo"
          name="licenseNo"
          required
          defaultValue={v.licenseNo}
          className={inputClass}
          {...describedBy("licenseNo", { error: e.licenseNo })}
        />
      </Field>
      <FormAlert error={state.error} />
      <SubmitButton pendingText="Creating account…">Create account</SubmitButton>
      <p className="text-sm text-zinc-700">
        Already have an account?{" "}
        <Link href="/auth/login" className="text-teal-800 underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
