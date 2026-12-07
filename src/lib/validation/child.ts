import { compact, type Parsed, readCheckbox, readString } from "./common";

/** Inclusion age range (PRD section 1). Mirrors the child.age_years check constraint. */
export const CHILD_AGE_MIN = 3;
export const CHILD_AGE_MAX = 7;
export const NOTES_MAX = 2000;

const ALIAS_RE = /^C-[0-9]{4,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in the Philippines as YYYY-MM-DD. */
export function todayInManila(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export type ChildDetails = {
  ageYears: number;
  repairDate: string | null;
  notes: string | null;
};
export type ChildCreateInput = ChildDetails & {
  aliasCode: string;
  consentOnFile: true;
  exclusionConfirmed: true;
};
export type ChildField =
  "aliasCode" | "ageYears" | "repairDate" | "notes" | "consentOnFile" | "exclusionConfirmed";

function parseDetails(form: FormData, today: string) {
  const ageRaw = readString(form, "ageYears");
  const age = Number(ageRaw);
  const repairDate = readString(form, "repairDate");
  const notes = readString(form, "notes");

  const data: ChildDetails = {
    ageYears: age,
    repairDate: repairDate || null,
    notes: notes || null,
  };
  const errors = {
    ageYears:
      !ageRaw || !Number.isInteger(age) || age < CHILD_AGE_MIN || age > CHILD_AGE_MAX
        ? `Choose an age from ${CHILD_AGE_MIN} to ${CHILD_AGE_MAX}.`
        : undefined,
    repairDate: !repairDate
      ? undefined
      : !isRealDate(repairDate)
        ? "Enter a valid date."
        : repairDate > today
          ? "The repair date cannot be in the future."
          : undefined,
    notes: notes.length > NOTES_MAX ? `Use at most ${NOTES_MAX} characters.` : undefined,
  };
  return { data, errors };
}

export function parseChildCreate(
  form: FormData,
  today: string = todayInManila(),
): Parsed<ChildCreateInput, ChildField> {
  const aliasCode = readString(form, "aliasCode").toUpperCase();
  const consent = readCheckbox(form, "consentOnFile");
  const inclusion = readCheckbox(form, "exclusionConfirmed");
  const details = parseDetails(form, today);

  const errors = compact<ChildField>({
    aliasCode: !aliasCode
      ? "Enter an alias code."
      : !ALIAS_RE.test(aliasCode)
        ? "Use the format C-0007 (C, a dash and at least 4 digits)."
        : undefined,
    ...details.errors,
    consentOnFile: consent ? undefined : "Confirm that parent or guardian consent is on file.",
    exclusionConfirmed: inclusion
      ? undefined
      : "Confirm that the child meets the inclusion criteria.",
  });
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: { ...details.data, aliasCode, consentOnFile: true, exclusionConfirmed: true },
  };
}

export function parseChildUpdate(
  form: FormData,
  today: string = todayInManila(),
): Parsed<ChildDetails, "ageYears" | "repairDate" | "notes"> {
  const { data, errors } = parseDetails(form, today);
  const compacted = compact(errors);
  return Object.keys(compacted).length ? { ok: false, errors: compacted } : { ok: true, data };
}
