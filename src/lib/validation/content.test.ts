import { describe, expect, it } from "vitest";
import { itemStatus, pictureUrl, summarise } from "../content-shared";
import { parseContentItem } from "./content";

function form(values: Record<string, string | File>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const png = (bytes = 10) => new File([new Uint8Array(bytes)], "pig.png", { type: "image/png" });

describe("parseContentItem (F3)", () => {
  it("accepts a stage 3 word with position and picture", () => {
    const pic = png();
    const r = parseContentItem(
      form({ stage: "3", text: " pig ", wordPosition: "initial", active: "on", picture: pic }),
    );
    expect(r).toEqual({
      ok: true,
      data: {
        stage: 3,
        text: "pig",
        ipa: null,
        wordPosition: "initial",
        active: true,
        picture: pic,
        removePicture: false,
      },
    });
  });

  it("requires a position at stage 3", () => {
    const r = parseContentItem(form({ stage: "3", text: "pig" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual(["wordPosition"]);
  });

  it("drops position and picture at stages 1 and 2", () => {
    const r = parseContentItem(
      form({ stage: "2", text: "pa", wordPosition: "final", picture: png() }),
    );
    expect(r.ok && r.data).toMatchObject({ wordPosition: null, picture: null, active: false });
  });

  it("allows stage 4 without a position", () => {
    const r = parseContentItem(form({ stage: "4", text: "Pick up the cup." }));
    expect(r.ok && r.data.wordPosition).toBeNull();
  });

  it("rejects bad stage, empty text, unsupported or large pictures", () => {
    expect(parseContentItem(form({ stage: "5", text: "x" })).ok).toBe(false);
    expect(parseContentItem(form({ stage: "1", text: "  " })).ok).toBe(false);

    const svg = new File(["<svg/>"], "x.svg", { type: "image/svg+xml" });
    const r1 = parseContentItem(
      form({ stage: "3", text: "pig", wordPosition: "initial", picture: svg }),
    );
    expect(!r1.ok && r1.errors.picture).toMatch(/PNG, JPEG or WebP/);

    const big = png(2 * 1024 * 1024 + 1);
    const r2 = parseContentItem(
      form({ stage: "3", text: "pig", wordPosition: "initial", picture: big }),
    );
    expect(!r2.ok && r2.errors.picture).toMatch(/2 MB/);
  });

  it("treats an empty file input as no new picture", () => {
    const empty = new File([], "", { type: "application/octet-stream" });
    const r = parseContentItem(
      form({ stage: "3", text: "pig", wordPosition: "final", picture: empty }),
    );
    expect(r.ok && r.data.picture).toBeNull();
  });
});

describe("itemStatus", () => {
  it("is ready only when active with an approved clip", () => {
    expect(itemStatus({ active: true, clipApproved: true })).toBe("ready");
    expect(itemStatus({ active: true, clipApproved: false })).toBe("pending");
    expect(itemStatus({ active: false, clipApproved: true })).toBe("inactive");
  });
});

describe("summarise", () => {
  it("counts items per stage and status", () => {
    expect(
      summarise([
        { stage: 1, status: "ready" },
        { stage: 1, status: "pending" },
        { stage: 3, status: "ready" },
        { stage: 3, status: "ready" },
      ]),
    ).toEqual({
      1: { ready: 1, pending: 1, inactive: 0 },
      3: { ready: 2, pending: 0, inactive: 0 },
    });
  });
});

describe("pictureUrl", () => {
  it("builds a public storage URL, encoding path segments", () => {
    expect(pictureUrl("items/a b/c.png", "https://x.supabase.co/")).toBe(
      "https://x.supabase.co/storage/v1/object/public/content-pictures/items/a%20b/c.png",
    );
  });
});

describe("item pronunciation (F4)", () => {
  const ipa = (value: string) => parseContentItem(form({ stage: "2", text: "pa", ipa: value }));

  it("keeps IPA, dropping brackets or slashes around it", () => {
    expect(ipa("pɑ")).toMatchObject({ ok: true, data: { ipa: "pɑ" } });
    expect(ipa(" [pɑ] ")).toMatchObject({ ok: true, data: { ipa: "pɑ" } });
    expect(ipa("/pɑ/")).toMatchObject({ ok: true, data: { ipa: "pɑ" } });
    expect(ipa("")).toMatchObject({ ok: true, data: { ipa: null } });
  });

  it("refuses characters that could break the SSML, and very long values", () => {
    expect(ipa('p"><x')).toMatchObject({ ok: false, errors: { ipa: "Use IPA symbols only." } });
    expect(ipa("p".repeat(101))).toMatchObject({ ok: false });
  });
});
