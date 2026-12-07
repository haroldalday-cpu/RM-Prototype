import type { Metadata } from "next";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create account · Articulation Therapy Tool" };

export default function SignUpPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold text-zinc-900">Create an SLP account</h1>
      <p className="mb-6 text-sm text-zinc-700">For licensed speech-language pathologists.</p>
      <SignUpForm />
    </>
  );
}
