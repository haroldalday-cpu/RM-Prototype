import type { FieldErrors } from "./validation/common";

/** State returned by a Server Action to a form using useActionState. */
export type FormState<K extends string = string> = {
  errors?: FieldErrors<K>;
  /** Form-level error, shown above the submit button. */
  error?: string;
  /** Form-level success message. */
  success?: string;
  /** Submitted values (never passwords), so fields keep what the user typed. */
  values?: Partial<Record<K, string>>;
};

export const initialFormState: FormState = {};

/** Copies the named string fields from FormData, for re-filling a form after an error. */
export function echoValues<K extends string>(
  form: FormData,
  keys: readonly K[],
): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const k of keys) {
    const v = form.get(k);
    if (typeof v === "string") out[k] = v;
  }
  return out;
}
