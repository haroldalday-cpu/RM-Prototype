"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { describedBy, Field, FormAlert, inputClass, SubmitButton } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import type { LoginField } from "@/lib/validation/auth";
import { signIn } from "../actions";

const LINK_ERROR = "That link is invalid or has expired. Request a new one.";

export function LoginForm() {
  const params = useSearchParams();
  const [state, action] = useActionState(signIn, {} as FormState<LoginField>);
  const e = state.errors ?? {};
  const linkError = params.get("error") === "link" && !state.error ? LINK_ERROR : undefined;

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      <Field id="email" label="Email" error={e.email}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
          className={inputClass}
          {...describedBy("email", { error: e.email })}
        />
      </Field>
      <Field id="password" label="Password" error={e.password}>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
          {...describedBy("password", { error: e.password })}
        />
      </Field>
      <FormAlert error={state.error ?? linkError} />
      <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
      <div className="flex flex-col gap-2 text-sm">
        <Link href="/auth/forgot-password" className="text-teal-800 underline">
          Forgot your password?
        </Link>
        <p className="text-zinc-700">
          New here?{" "}
          <Link href="/auth/sign-up" className="text-teal-800 underline">
            Create an SLP account
          </Link>
        </p>
      </div>
    </form>
  );
}
