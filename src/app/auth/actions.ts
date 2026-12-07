"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { echoValues, type FormState } from "@/lib/form-state";
import { safeNextPath } from "@/lib/safe-next-path";
import { createClient } from "@/lib/supabase/server";
import {
  parseEmailOnly,
  parseLogin,
  parseNewPassword,
  parseSignUp,
  type LoginField,
  type NewPasswordField,
  type SignUpField,
} from "@/lib/validation/auth";

/** Base URL for links in auth emails. SITE_URL wins; else the request origin. */
async function siteUrl(): Promise<string> {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export async function signUp(
  _prev: FormState<SignUpField>,
  form: FormData,
): Promise<FormState<SignUpField>> {
  const values = echoValues(form, ["fullName", "email", "licenseNo"] as const);
  const parsed = parseSignUp(form);
  if (!parsed.ok) return { errors: parsed.errors, values };

  const { fullName, email, password, licenseNo } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Read by the handle_new_user trigger to create the slp row.
      data: { full_name: fullName, license_no: licenseNo },
      emailRedirectTo: `${await siteUrl()}/auth/confirm?next=/slp/children`,
    },
  });

  if (error) {
    if (error.code === "user_already_exists" || /already registered/i.test(error.message)) {
      return { error: "An account with this email already exists. Sign in instead.", values };
    }
    if (error.code === "weak_password") {
      return { errors: { password: error.message }, values };
    }
    return { error: "Could not create the account. Please try again.", values };
  }

  // With email confirmation on, there is no session until the link is clicked.
  if (!data.session) {
    return { success: "Account created. Check your email for a link to confirm it, then sign in." };
  }
  redirect("/slp/children");
}

export async function signIn(
  _prev: FormState<LoginField>,
  form: FormData,
): Promise<FormState<LoginField>> {
  const values = echoValues(form, ["email"] as const);
  const parsed = parseLogin(form);
  if (!parsed.ok) return { errors: parsed.errors, values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: "Confirm your email address first: use the link we sent you.", values };
    }
    // Same message for unknown email and wrong password.
    return { error: "The email or password is incorrect.", values };
  }
  redirect(safeNextPath(form.get("next")?.toString()));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/auth/login");
}

export async function requestPasswordReset(
  _prev: FormState<"email">,
  form: FormData,
): Promise<FormState<"email">> {
  const values = echoValues(form, ["email"] as const);
  const parsed = parseEmailOnly(form);
  if (!parsed.ok) return { errors: parsed.errors, values };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await siteUrl()}/auth/confirm?next=/auth/update-password`,
  });
  // Same answer whether or not the account exists, so emails cannot be probed.
  return {
    success: "If an account exists for that email, we sent a link to reset the password.",
  };
}

export async function updatePassword(
  _prev: FormState<NewPasswordField>,
  form: FormData,
): Promise<FormState<NewPasswordField>> {
  const parsed = parseNewPassword(form);
  if (!parsed.ok) return { errors: parsed.errors };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return { error: "The reset link has expired. Request a new one." };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") {
      return { errors: { password: "Choose a password different from your current one." } };
    }
    return { error: "Could not update the password. Please try again." };
  }
  redirect("/slp/children");
}
