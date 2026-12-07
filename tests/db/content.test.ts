// @vitest-environment node
/**
 * Content library rules (PRD F3): what counts as usable in a session, and what
 * SLPs may change.
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSlp, createTestDb, runAs, SOUND_P } from "./harness";

let db: PGlite;
let slp: string;
let itemPig: string;

beforeAll(async () => {
  db = await createTestDb();
  slp = await createSlp(db);
  itemPig = (
    await db.query<{ id: string }>("select id from public.content_item where text = 'pig'")
  ).rows[0].id;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

async function usableIds(actor: string): Promise<string[]> {
  return runAs(db, actor, async (tx) =>
    (await tx.query<{ id: string }>("select id from public.usable_content_item")).rows.map(
      (r) => r.id,
    ),
  );
}

describe("usable_content_item", () => {
  it("shows the seeded content for all 4 stages of /p/", async () => {
    await runAs(db, slp, async (tx) => {
      const { rows } = await tx.query<{ stage: number }>(
        "select distinct stage from public.usable_content_item where target_sound_id = $1 order by stage",
        [SOUND_P],
      );
      expect(rows.map((r) => r.stage)).toEqual([1, 2, 3, 4]);
    });
  });

  it("leaves out a new item until its clip is approved", async () => {
    const id = await runAs(
      db,
      slp,
      async (tx) =>
        (
          await tx.query<{ id: string }>(
            "insert into public.content_item (target_sound_id, stage, text, word_position) values ($1, 3, 'paper', 'initial') returning id",
            [SOUND_P],
          )
        ).rows[0].id,
      { persist: true },
    );
    expect(await usableIds(slp)).not.toContain(id);
  });

  it("leaves out inactive items", async () => {
    await runAs(db, slp, async (tx) => {
      await tx.query("update public.content_item set active = false where id = $1", [itemPig]);
      const { rows } = await tx.query("select 1 from public.usable_content_item where id = $1", [
        itemPig,
      ]);
      expect(rows).toHaveLength(0);
    });
  });

  it("is closed to anon", async () => {
    await expect(
      runAs(db, null, (tx) => tx.query("select 1 from public.usable_content_item")),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("editing items", () => {
  it("changing the text unlinks the clip, so the item is pending again", async () => {
    await runAs(db, slp, async (tx) => {
      await tx.query("update public.content_item set text = 'pigs' where id = $1", [itemPig]);
      const { rows } = await tx.query<{ clip_id: string | null }>(
        "select clip_id from public.content_item where id = $1",
        [itemPig],
      );
      expect(rows[0].clip_id).toBeNull();
    });
  });

  it("changing stage, position, picture or order keeps the clip", async () => {
    await runAs(db, slp, async (tx) => {
      await tx.query(
        "update public.content_item set word_position = 'initial', picture_path = 'items/x.png', sort_order = 9 where id = $1",
        [itemPig],
      );
      const { rows } = await tx.query("select 1 from public.usable_content_item where id = $1", [
        itemPig,
      ]);
      expect(rows).toHaveLength(1);
    });
  });

  it("SLPs cannot attach a clip to an item or move it to another sound", async () => {
    const clip = (
      await db.query<{ clip_id: string }>(
        "select clip_id from public.content_item where text = 'cup' limit 1",
      )
    ).rows[0].clip_id;
    await expect(
      runAs(db, slp, (tx) =>
        tx.query("update public.content_item set clip_id = $1 where id = $2", [clip, itemPig]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      runAs(db, slp, (tx) =>
        tx.query(
          "insert into public.content_item (target_sound_id, stage, text, clip_id) values ($1, 1, 'p', $2)",
          [SOUND_P, clip],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      runAs(db, slp, (tx) =>
        tx.query(
          "update public.content_item set target_sound_id = '10000000-0000-4000-8000-000000000002' where id = $1",
          [itemPig],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("stage 3 items need a word position; stages 1 and 2 cannot have one", async () => {
    await expect(
      runAs(db, slp, (tx) =>
        tx.query(
          "insert into public.content_item (target_sound_id, stage, text) values ($1, 3, 'pot')",
          [SOUND_P],
        ),
      ),
    ).rejects.toThrow(/content_item_word_position_by_stage/);
    await expect(
      runAs(db, slp, (tx) =>
        tx.query(
          "insert into public.content_item (target_sound_id, stage, text, word_position) values ($1, 2, 'po', 'final')",
          [SOUND_P],
        ),
      ),
    ).rejects.toThrow(/content_item_word_position_by_stage/);
  });
});

describe("picture storage", () => {
  it("creates a public content-pictures bucket limited to 2 MB PNG, JPEG or WebP", async () => {
    const { rows } = await db.query<{
      public: boolean;
      file_size_limit: string;
      allowed_mime_types: string[];
    }>(
      "select public, file_size_limit::text, allowed_mime_types from storage.buckets where id = 'content-pictures'",
    );
    expect(rows[0]).toEqual({
      public: true,
      file_size_limit: "2097152",
      allowed_mime_types: ["image/png", "image/jpeg", "image/webp"],
    });
  });

  it("lets SLPs upload to that bucket only", async () => {
    await db.query(
      "insert into storage.buckets (id, name) values ('other', 'other') on conflict do nothing",
    );
    await runAs(db, slp, (tx) =>
      tx.query(
        "insert into storage.objects (bucket_id, name) values ('content-pictures', 'items/a.png')",
      ),
    );
    await expect(
      runAs(db, slp, (tx) =>
        tx.query("insert into storage.objects (bucket_id, name) values ('other', 'a.png')"),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
