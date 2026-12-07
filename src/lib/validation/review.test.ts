import { describe, expect, it } from "vitest";
import { parseClipReview } from "./review";

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

describe("parseClipReview (F4)", () => {
  it("approves with or without a note", () => {
    expect(parseClipReview(form({ clipId: "c", intent: "approve" }))).toEqual({
      ok: true,
      data: { clipId: "c", decision: "approved", note: null },
    });
    expect(parseClipReview(form({ clipId: "c", intent: "approve", note: " Clear. " }))).toEqual({
      ok: true,
      data: { clipId: "c", decision: "approved", note: "Clear." },
    });
  });

  it("needs a note to reject", () => {
    expect(parseClipReview(form({ clipId: "c", intent: "reject", note: "  " }))).toMatchObject({
      ok: false,
      errors: { note: expect.stringMatching(/what is wrong/) },
    });
    expect(
      parseClipReview(form({ clipId: "c", intent: "reject", note: "Too fast." })),
    ).toMatchObject({ ok: true, data: { decision: "rejected", note: "Too fast." } });
  });

  it("refuses anything but approve or reject", () => {
    expect(parseClipReview(form({ clipId: "c", intent: "approved" })).ok).toBe(false);
    expect(parseClipReview(form({ intent: "approve" })).ok).toBe(false);
  });
});
