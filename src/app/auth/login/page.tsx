import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Articulation Therapy Tool" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold text-zinc-900">Sign in</h1>
      {/* The form reads the query string (?next=, ?error=), which is request data. */}
      <Suspense>
        <LoginForm />
      </Suspense>
    </>
  );
}
