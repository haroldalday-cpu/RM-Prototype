export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

export type Parsed<T, K extends string = string> =
  { ok: true; data: T } | { ok: false; errors: FieldErrors<K> };

/** Reads a string from FormData, trimmed unless `trim` is false. Missing or file values give "". */
export function readString(source: FormData, key: string, trim = true): string {
  const value = source.get(key);
  if (typeof value !== "string") return "";
  return trim ? value.trim() : value;
}

export function readCheckbox(source: FormData, key: string): boolean {
  const value = source.get(key);
  return value === "on" || value === "true";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | undefined {
  if (!email) return "Enter your email address.";
  if (email.length > 254 || !EMAIL_RE.test(email)) return "Enter a valid email address.";
  return undefined;
}

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72; // bcrypt limit used by Supabase Auth

export function validateNewPassword(password: string): string | undefined {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  return undefined;
}

/** Drops undefined entries so `{}` means "no errors". */
export function compact<K extends string>(errors: Record<K, string | undefined>): FieldErrors<K> {
  const out: FieldErrors<K> = {};
  for (const [k, v] of Object.entries(errors) as [K, string | undefined][]) {
    if (v) out[k] = v;
  }
  return out;
}
