import { describe, expect, it } from "vitest";
import { SUMMARY_MISSING } from "@/lib/report/template";
import { MAX_REPORT_LENGTH, parseReportForm } from "./report";

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe("parseReportForm", () => {
  it("defaults to save; approve only when intent is exactly approve", () => {
    const base = { sessionId: "s", finalText: "Text", editSeconds: "12" };
    expect(parseReportForm(form(base))).toMatchObject({ ok: true, data: { intent: "save" } });
    expect(parseReportForm(form({ ...base, intent: "APPROVE" }))).toMatchObject({
      data: { intent: "save" },
    });
    expect(parseReportForm(form({ ...base, intent: "approve" }))).toMatchObject({
      data: { intent: "approve", editSeconds: 12 },
    });
  });

  it("keeps line breaks and trims the ends", () => {
    const r = parseReportForm(form({ sessionId: "s", finalText: "  A\r\nB  " }));
    expect(r).toMatchObject({ ok: true, data: { finalText: "A\nB" } });
  });

  it("clamps edit seconds", () => {
    const secs = (v: string) => {
      const r = parseReportForm(form({ sessionId: "s", finalText: "x", editSeconds: v }));
      return r.ok ? r.data.editSeconds : null;
    };
    expect(secs("-5")).toBe(0);
    expect(secs("abc")).toBe(0);
    expect(secs("999999")).toBe(86400);
  });

  it("rejects empty or very long text", () => {
    expect(parseReportForm(form({ sessionId: "s", finalText: "  " })).ok).toBe(false);
    expect(
      parseReportForm(form({ sessionId: "s", finalText: "a".repeat(MAX_REPORT_LENGTH + 1) })).ok,
    ).toBe(false);
  });

  it("will not approve while the missing-summary note is still in the text", () => {
    const text = `Facts\n\nSummary\n${SUMMARY_MISSING}`;
    expect(parseReportForm(form({ sessionId: "s", finalText: text, intent: "save" })).ok).toBe(
      true,
    );
    expect(parseReportForm(form({ sessionId: "s", finalText: text, intent: "approve" }))).toEqual({
      ok: false,
      errors: { finalText: expect.stringMatching(/Write the summary/) },
    });
  });
});
