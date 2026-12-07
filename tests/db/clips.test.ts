// @vitest-environment node
/**
 * Mascot clip pipeline and approval in the database (PRD F4, principle 3).
 * Done when: a reviewer can approve a clip, and only approved clips play in a session.
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSlp, createTestDb, runAs, SOUND_P } from "./harness";

const SERVICE = { role: "service_role" } as const;

let db: PGlite;
let reviewer: string;
let slp: string;
let child: string;

beforeAll(async () => {
  db = await createTestDb();
  reviewer = await createSlp(db, { reviewer: true });
  slp = await createSlp(db);
  child = await runAs(
    db,
    slp,
    async (tx) =>
      (
        await tx.query<{ id: string }>(
          `insert into public.child (alias_code, age_years, exclusion_confirmed, consent_on_file)
           values ('C-0801', 5, true, true) returning id`,
        )
      ).rows[0].id,
    { persist: true },
  );
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const one = async <T>(tx: Transaction, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0];

/** A new item at stage 2 for /p/, with no clip, committed. */
async function newItem(text: string) {
  return runAs(
    db,
    slp,
    async (tx) =>
      (
        await one<{ id: string }>(
          tx,
          `insert into public.content_item (target_sound_id, stage, text, ipa)
           values ($1, 2, $2, 'pɑ') returning id`,
          [SOUND_P, text],
        )
      ).id,
    { persist: true },
  );
}

const attach = (
  tx: Transaction,
  itemId: string,
  clipId: string,
  path = `clips/${itemId}/${clipId}.wav`,
) =>
  tx.query(
    `select public.attach_new_clip($1, $2, '<speak/>', $3, '[{"t":0,"shape":"X"},{"t":0.1,"shape":"A"}]', 'bilabial-stop')`,
    [itemId, clipId, path],
  );

const usable = async (tx: Transaction, itemId: string) =>
  (await tx.query("select 1 from public.usable_content_item where id = $1", [itemId])).rows
    .length === 1;

describe("seeded pronunciation", () => {
  it("gives stage 1 and 2 items IPA for the phoneme tag", async () => {
    const { rows } = await db.query<{ text: string; ipa: string }>(
      `select ci.text, ci.ipa from public.content_item ci
        where ci.stage in (1, 2) and ci.text in ('g', 'pa', 'gee', 'oos') order by ci.text`,
    );
    expect(rows).toEqual([
      { text: "g", ipa: "ɡ" },
      { text: "gee", ipa: "ɡi" },
      { text: "oos", ipa: "us" },
      { text: "pa", ipa: "pɑ" },
    ]);
  });
});

describe("the pipeline's write (attach_new_clip)", () => {
  it("links a new unapproved clip; the item stays out of sessions", async () => {
    const itemId = await newItem("pah");
    await runAs(db, SERVICE, async (tx) => {
      await attach(tx, itemId, "30000000-0000-4000-8000-000000000001");
      const clip = await one<{ slp_approved: boolean; tongue_view_key: string }>(
        tx,
        "select slp_approved, tongue_view_key from public.mascot_clip where id = '30000000-0000-4000-8000-000000000001'",
      );
      expect(clip).toEqual({ slp_approved: false, tongue_view_key: "bilabial-stop" });
      expect(
        (
          await one<{ clip_id: string }>(
            tx,
            "select clip_id from public.content_item where id = $1",
            [itemId],
          )
        ).clip_id,
      ).toBe("30000000-0000-4000-8000-000000000001");
      expect(await usable(tx, itemId)).toBe(false);
    });
  });

  it("is for server scripts only, and refuses placeholder audio", async () => {
    const itemId = await newItem("pay");
    for (const who of [slp, reviewer, null]) {
      await expect(
        runAs(db, who, (tx) => attach(tx, itemId, "30000000-0000-4000-8000-000000000002")),
      ).rejects.toThrow(/permission denied/);
    }
    await expect(
      runAs(db, SERVICE, (tx) =>
        attach(tx, itemId, "30000000-0000-4000-8000-000000000003", "placeholder/x.mp3"),
      ),
    ).rejects.toThrow(/real audio/);
  });
});

describe("review and sessions (done when)", () => {
  it("only an approved clip makes the item usable, and only reviewers can approve", async () => {
    const itemId = await newItem("pie");
    const clipId = "30000000-0000-4000-8000-000000000010";
    await runAs(db, SERVICE, (tx) => attach(tx, itemId, clipId), { persist: true });

    // A session cannot rate the item while its clip waits for review.
    await expect(
      runAs(db, slp, async (tx) => {
        const s = await one<{ id: string }>(
          tx,
          "insert into public.session (child_id, target_sound_id, status) values ($1, $2, 'live') returning id",
          [child, SOUND_P],
        );
        await tx.query(
          "insert into public.trial (session_id, content_item_id, stage, rating) values ($1, $2, 2, 'correct')",
          [s.id, itemId],
        );
      }),
    ).rejects.toThrow(/pending approval/);

    await expect(
      runAs(db, slp, (tx) => tx.query("select public.review_clip($1, 'approved')", [clipId])),
    ).rejects.toThrow(/Only content reviewers/);

    await runAs(
      db,
      reviewer,
      (tx) =>
        tx.query("select public.review_clip($1, 'approved', 'Clear /p/, mouth closes on time.')", [
          clipId,
        ]),
      { persist: true },
    );

    await runAs(db, slp, async (tx) => {
      expect(await usable(tx, itemId)).toBe(true);
      const s = await one<{ id: string }>(
        tx,
        "insert into public.session (child_id, target_sound_id, status) values ($1, $2, 'live') returning id",
        [child, SOUND_P],
      );
      await tx.query(
        "insert into public.trial (session_id, content_item_id, stage, rating) values ($1, $2, 2, 'correct')",
        [s.id, itemId],
      );
      const review = await one<{ decision: string; note: string }>(
        tx,
        "select decision, note from public.clip_review where clip_id = $1",
        [clipId],
      );
      expect(review).toEqual({ decision: "approved", note: "Clear /p/, mouth closes on time." });
    });
  });

  it("a rejection needs a note and keeps the item out", async () => {
    const itemId = await newItem("pow");
    const clipId = "30000000-0000-4000-8000-000000000020";
    await runAs(db, SERVICE, (tx) => attach(tx, itemId, clipId), { persist: true });
    await expect(
      runAs(db, reviewer, (tx) =>
        tx.query("select public.review_clip($1, 'rejected', '  ')", [clipId]),
      ),
    ).rejects.toThrow(/needs a note/);
    await runAs(db, reviewer, async (tx) => {
      await tx.query("select public.review_clip($1, 'rejected', 'Vowel too long.')", [clipId]);
      expect(await usable(tx, itemId)).toBe(false);
    });
  });
});

describe("pronunciation edits", () => {
  it("changing an item's IPA unlinks its clip; bad characters are refused", async () => {
    const itemId = await newItem("poo-ipa");
    await runAs(db, SERVICE, (tx) => attach(tx, itemId, "30000000-0000-4000-8000-000000000030"), {
      persist: true,
    });
    await runAs(db, slp, async (tx) => {
      await tx.query("update public.content_item set ipa = 'pu' where id = $1", [itemId]);
      const r = await one<{ clip_id: string | null }>(
        tx,
        "select clip_id from public.content_item where id = $1",
        [itemId],
      );
      expect(r.clip_id).toBeNull();
    });
    await expect(
      runAs(db, slp, (tx) =>
        tx.query(`update public.content_item set ipa = 'p"><x' where id = $1`, [itemId]),
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it("does not let an SLP link a clip themselves", async () => {
    const itemId = await newItem("pea-link");
    await expect(
      runAs(db, slp, (tx) =>
        tx.query(
          "update public.content_item set clip_id = (select id from public.mascot_clip limit 1) where id = $1",
          [itemId],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
