import { readString, type Parsed } from "./common";

export type ClipReviewField = "note";

export type ClipReviewInput = {
  clipId: string;
  decision: "approved" | "rejected";
  note: string | null;
};

export const MAX_REVIEW_NOTE = 1000;

/** Approve needs no note; Reject needs one (the database enforces the same). */
export function parseClipReview(form: FormData): Parsed<ClipReviewInput, ClipReviewField> {
  const clipId = readString(form, "clipId");
  const intent = readString(form, "intent");
  const note = readString(form, "note");
  if (!clipId || (intent !== "approve" && intent !== "reject")) {
    return { ok: false, errors: { note: "Choose Approve or Reject." } };
  }
  if (note.length > MAX_REVIEW_NOTE) {
    return { ok: false, errors: { note: `Keep the note under ${MAX_REVIEW_NOTE} characters.` } };
  }
  if (intent === "reject" && !note) {
    return { ok: false, errors: { note: "Say what is wrong with the clip, so it can be fixed." } };
  }
  return {
    ok: true,
    data: { clipId, decision: intent === "approve" ? "approved" : "rejected", note: note || null },
  };
}
