import { describe, expect, it } from "vitest";
import { parseLogin, parseNewPassword, parseSignUp } from "./auth";
import { parseChildCreate, parseChildUpdate, todayInManila } from "./child";
import { safeNextPath } from "../safe-next-path";

function form(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const validSignUp = {
  fullName: "  Ana   Reyes ",
  email: "Ana@Example.PH",
  password: "correct horse",
  licenseNo: "0012345",
};

describe("parseSignUp", () => {
  it("normalises valid input", () => {
    expect(parseSignUp(form(validSignUp))).toEqual({
      ok: true,
      data: {
        fullName: "Ana Reyes",
        email: "ana@example.ph",
        password: "correct horse",
        licenseNo: "0012345",
      },
    });
  });

  it("reports every missing field", () => {
    const r = parseSignUp(form({}));
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual(["email", "fullName", "licenseNo", "password"]);
  });

  it("requires an 8-character password and a plausible license number", () => {
    const r = parseSignUp(form({ ...validSignUp, password: "short", licenseNo: "12 34" }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.password).toMatch(/8 characters/);
      expect(r.errors.licenseNo).toBeDefined();
    }
  });
});

describe("parseLogin / parseNewPassword", () => {
  it("does not trim passwords", () => {
    const r = parseLogin(form({ email: "a@b.co", password: " pass " }));
    expect(r).toEqual({ ok: true, data: { email: "a@b.co", password: " pass " } });
  });

  it("requires matching new passwords", () => {
    const r = parseNewPassword(form({ password: "abcdefgh", confirmPassword: "abcdefgx" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.confirmPassword).toMatch(/do not match/);
  });
});

describe("parseChildCreate (F2)", () => {
  const today = "2026-12-07";
  const valid = {
    aliasCode: "c-0007",
    ageYears: "5",
    repairDate: "2023-03-15",
    notes: "  ",
    consentOnFile: "on",
    exclusionConfirmed: "on",
  };

  it("accepts a complete profile", () => {
    expect(parseChildCreate(form(valid), today)).toEqual({
      ok: true,
      data: {
        aliasCode: "C-0007",
        ageYears: 5,
        repairDate: "2023-03-15",
        notes: null,
        consentOnFile: true,
        exclusionConfirmed: true,
      },
    });
  });

  it("cannot be created without both checkboxes", () => {
    const noConsent: Record<string, string> = { ...valid };
    delete noConsent.consentOnFile;
    const noInclusion: Record<string, string> = { ...valid };
    delete noInclusion.exclusionConfirmed;

    const a = parseChildCreate(form(noConsent), today);
    const b = parseChildCreate(form(noInclusion), today);
    expect(a.ok || b.ok).toBe(false);
    if (!a.ok) expect(Object.keys(a.errors)).toEqual(["consentOnFile"]);
    if (!b.ok) expect(Object.keys(b.errors)).toEqual(["exclusionConfirmed"]);
  });

  it("rejects a real name as the alias code", () => {
    const r = parseChildCreate(form({ ...valid, aliasCode: "Juan" }), today);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.aliasCode).toMatch(/C-0007/);
  });

  it("checks age range, real dates and future dates", () => {
    for (const [field, value] of [
      ["ageYears", "8"],
      ["ageYears", "2"],
      ["ageYears", "4.5"],
      ["ageYears", ""],
      ["repairDate", "2023-02-30"],
      ["repairDate", "2026-12-08"],
    ] as const) {
      const r = parseChildCreate(form({ ...valid, [field]: value }), today);
      expect(r.ok, `${field}=${value}`).toBe(false);
      if (!r.ok) expect(Object.keys(r.errors), `${field}=${value}`).toEqual([field]);
    }
  });

  it("allows a repair date of today and no repair date", () => {
    expect(parseChildCreate(form({ ...valid, repairDate: today }), today).ok).toBe(true);
    expect(parseChildCreate(form({ ...valid, repairDate: "" }), today).ok).toBe(true);
  });

  it("update ignores alias and checkboxes", () => {
    expect(parseChildUpdate(form({ ageYears: "6", notes: "Prefers stickers" }), today)).toEqual({
      ok: true,
      data: { ageYears: 6, repairDate: null, notes: "Prefers stickers" },
    });
  });
});

describe("todayInManila", () => {
  it("uses Philippine time (UTC+8)", () => {
    expect(todayInManila(new Date("2026-12-07T16:30:00Z"))).toBe("2026-12-08");
    expect(todayInManila(new Date("2026-12-07T15:30:00Z"))).toBe("2026-12-07");
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/slp/children?show=archived")).toBe("/slp/children?show=archived");
  });

  it("falls back for anything off-site or missing", () => {
    for (const bad of [
      null,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "slp",
    ]) {
      expect(safeNextPath(bad)).toBe("/slp/children");
    }
  });
});
