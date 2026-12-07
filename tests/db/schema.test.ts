// @vitest-environment node
/**
 * Schema, seed and constraint tests that do not depend on who is signed in.
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RATING_CODES } from "@/config/rating-scale";
import { createSlp, createTestDb, runAs } from "./harness";

let db: PGlite;
let slp: string;

beforeAll(async () => {
  db = await createTestDb();
  slp = await createSlp(db);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("rating scale", () => {
  it("database check constraint matches src/config/rating-scale.ts", async () => {
    const { rows } = await db.query<{ def: string }>(
      `select pg_get_constraintdef(c.oid) as def from pg_constraint c
       where c.conrelid = 'public.trial'::regclass and c.contype = 'c'
         and pg_get_constraintdef(c.oid) like '%rating%'`,
    );
    expect(rows).toHaveLength(1);
    const codes = [...rows[0].def.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]);
    expect(codes.sort()).toEqual([...RATING_CODES].sort());
  });
});

describe("seed data", () => {
  it("seeds the 7 placeholder pressure consonants", async () => {
    const { rows } = await db.query<{ ipa: string; is_placeholder: boolean }>(
      "select ipa, is_placeholder from public.target_sound order by sort_order",
    );
    expect(rows.map((r) => r.ipa)).toEqual(["p", "b", "t", "d", "k", "ɡ", "s"]);
    expect(rows.every((r) => r.is_placeholder)).toBe(true);
  });

  it("has items at all 4 stages for every sound, with all 3 word positions at stage 3", async () => {
    const { rows } = await db.query<{ ipa: string; stages: number[]; positions: string[] }>(
      `select ts.ipa,
              array_agg(distinct ci.stage order by ci.stage) as stages,
              array_agg(distinct ci.word_position order by ci.word_position)
                filter (where ci.stage = 3) as positions
       from public.target_sound ts join public.content_item ci on ci.target_sound_id = ts.id
       group by ts.ipa`,
    );
    expect(rows).toHaveLength(7);
    for (const r of rows) {
      expect(r.stages, r.ipa).toEqual([1, 2, 3, 4]);
      expect(r.positions, r.ipa).toEqual(["final", "initial", "medial"]);
    }
  });

  it("gives every seeded item an approved placeholder clip, logged as a seed approval", async () => {
    const { rows } = await db.query<{ items: number; usable: number; logged: number }>(
      `select (select count(*)::int from public.content_item) as items,
              (select count(*)::int from public.usable_content_item) as usable,
              (select count(*)::int from public.clip_review
                where decision = 'approved' and note like 'Placeholder clip approved by seed data%') as logged`,
    );
    expect(rows[0].items).toBeGreaterThan(0);
    expect(rows[0].usable).toBe(rows[0].items);
    expect(rows[0].logged).toBe(rows[0].items);

    const clip = await db.query<{ audio_path: string; ssml: string; tongue_view_key: string }>(
      `select mc.audio_path, mc.ssml, mc.tongue_view_key from public.content_item ci
       join public.mascot_clip mc on mc.id = ci.clip_id
       join public.target_sound ts on ts.id = ci.target_sound_id
       where ts.ipa = 'k' and ci.stage = 1`,
    );
    expect(clip.rows[0].audio_path).toMatch(/^placeholder\//);
    expect(clip.rows[0].ssml).toContain('<phoneme alphabet="ipa" ph="k">');
    expect(clip.rows[0].tongue_view_key).toBe("velar-stop");
  });
});

describe("sign-up", () => {
  it("creates an slp row from sign-up data, never with reviewer rights", async () => {
    const id = await createSlp(db, {
      meta: { full_name: "Ana Reyes", license_no: "0012345", can_review_content: true },
    });
    const { rows } = await db.query<{
      full_name: string;
      license_no: string;
      can_review_content: boolean;
    }>("select full_name, license_no, can_review_content from public.slp where id = $1", [id]);
    expect(rows[0]).toEqual({
      full_name: "Ana Reyes",
      license_no: "0012345",
      can_review_content: false,
    });
  });

  it("refuses sign-up without a license number", async () => {
    await expect(createSlp(db, { meta: { license_no: null } })).rejects.toThrow(/license_no/);
  });
});

describe("child profile rules (F2)", () => {
  const insertChild = (alias: string, consent: boolean, inclusion: boolean, age = 5) =>
    runAs(db, slp, (tx) =>
      tx.query(
        `insert into public.child (alias_code, age_years, consent_on_file, exclusion_confirmed)
         values ($1, $2, $3, $4)`,
        [alias, age, consent, inclusion],
      ),
    );

  it("requires both the consent and the inclusion checkboxes", async () => {
    await expect(insertChild("C-0201", false, true)).rejects.toThrow(/consent_on_file/);
    await expect(insertChild("C-0201", true, false)).rejects.toThrow(/exclusion_confirmed/);
    await expect(insertChild("C-0201", true, true)).resolves.toBeDefined();
  });

  it("accepts only alias codes like C-0007, so a name cannot be stored", async () => {
    await expect(insertChild("Juan dela Cruz", true, true)).rejects.toThrow(/alias_code/);
    await expect(insertChild("c-7", true, true)).rejects.toThrow(/alias_code/);
  });

  it("accepts only ages 3 to 7", async () => {
    await expect(insertChild("C-0202", true, true, 2)).rejects.toThrow(/age_years/);
    await expect(insertChild("C-0202", true, true, 8)).rejects.toThrow(/age_years/);
  });

  it("suggests sequential alias codes", async () => {
    await runAs(db, slp, async (tx) => {
      const a = (await tx.query<{ c: string }>("select public.next_alias_code() as c")).rows[0].c;
      const b = (await tx.query<{ c: string }>("select public.next_alias_code() as c")).rows[0].c;
      expect(a).toMatch(/^C-\d{4}$/);
      expect(Number(b.slice(2))).toBe(Number(a.slice(2)) + 1);
    });
  });
});

describe("sessions", () => {
  it("generates a 6-character pair code without look-alike characters", async () => {
    const { rows } = await db.query<{ c: string }>(
      "select public.new_pair_code() as c from generate_series(1, 50)",
    );
    for (const { c } of rows) expect(c).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
});
