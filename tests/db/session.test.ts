// @vitest-environment node
/**
 * Live session rules in the database (PRD F6).
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSlp, createTestDb, runAs, SOUND_P } from "./harness";

let db: PGlite;
let slpA: string;
let slpB: string;
let child: string;
let itemStage1: string;
let itemStage2: string;

beforeAll(async () => {
  db = await createTestDb();
  slpA = await createSlp(db);
  slpB = await createSlp(db);
  child = await runAs(
    db,
    slpA,
    async (tx) =>
      (
        await tx.query<{ id: string }>(
          `insert into public.child (alias_code, age_years, exclusion_confirmed, consent_on_file)
           values ('C-0301', 5, true, true) returning id`,
        )
      ).rows[0].id,
    { persist: true },
  );
  const pick = async (stage: number) =>
    (
      await db.query<{ id: string }>(
        "select id from public.usable_content_item where target_sound_id = $1 and stage = $2 limit 1",
        [SOUND_P, stage],
      )
    ).rows[0].id;
  itemStage1 = await pick(1);
  itemStage2 = await pick(2);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

async function newSession(tx: Transaction) {
  return (
    await tx.query<{ id: string; pair_code: string; status: string }>(
      `insert into public.session (child_id, target_sound_id, current_stage, current_item_id, planned_item_ids)
       values ($1, $2, 1, $3, array[$3]::uuid[]) returning id, pair_code, status`,
      [child, SOUND_P, itemStage1],
    )
  ).rows[0];
}

const rate = (
  tx: Transaction,
  sessionId: string,
  item: string,
  stage: number,
  rating = "correct",
) =>
  tx.query(
    "insert into public.trial (session_id, content_item_id, stage, rating) values ($1, $2, $3, $4)",
    [sessionId, item, stage, rating],
  );

describe("session lifecycle", () => {
  it("starts in setup with a pair code, then goes live and ends with times stamped", async () => {
    await runAs(db, slpA, async (tx) => {
      const s = await newSession(tx);
      expect(s.status).toBe("setup");
      expect(s.pair_code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

      await tx.query("update public.session set status = 'live' where id = $1", [s.id]);
      await tx.query("update public.session set status = 'ended' where id = $1", [s.id]);
      const { rows } = await tx.query<{ started_at: string | null; ended_at: string | null }>(
        "select started_at, ended_at from public.session where id = $1",
        [s.id],
      );
      expect(rows[0].started_at).not.toBeNull();
      expect(rows[0].ended_at).not.toBeNull();
    });
  });

  it("cannot go backwards from ended", async () => {
    await expect(
      runAs(db, slpA, async (tx) => {
        const s = await newSession(tx);
        await tx.query("update public.session set status = 'ended' where id = $1", [s.id]);
        await tx.query("update public.session set status = 'live' where id = $1", [s.id]);
      }),
    ).rejects.toThrow(/cannot go from ended to live/);
  });

  it("rejects new ratings once the session has ended", async () => {
    await expect(
      runAs(db, slpA, async (tx) => {
        const s = await newSession(tx);
        await tx.query("update public.session set status = 'ended' where id = $1", [s.id]);
        await rate(tx, s.id, itemStage1, 1);
      }),
    ).rejects.toThrow(/session has ended/);
  });

  it("stores 20 trials across 2 stages and a stage advance (F6 done-when)", async () => {
    await runAs(db, slpA, async (tx) => {
      const s = await newSession(tx);
      await tx.query("update public.session set status = 'live' where id = $1", [s.id]);
      for (let i = 0; i < 10; i++)
        await rate(tx, s.id, itemStage1, 1, i % 3 ? "correct" : "distortion");
      await tx.query(
        `insert into public.stage_progress (child_id, target_sound_id, current_stage, advanced_by)
         values ($1, $2, 2, $3)
         on conflict (child_id, target_sound_id)
         do update set current_stage = 2, advanced_by = $3, advanced_at = now()`,
        [child, SOUND_P, slpA],
      );
      await tx.query(
        "update public.session set current_stage = 2, current_item_id = $2 where id = $1",
        [s.id, itemStage2],
      );
      for (let i = 0; i < 10; i++) await rate(tx, s.id, itemStage2, 2);

      const { rows } = await tx.query<{ stage: number; n: number }>(
        "select stage, count(*)::int as n from public.trial where session_id = $1 group by stage order by stage",
        [s.id],
      );
      expect(rows).toEqual([
        { stage: 1, n: 10 },
        { stage: 2, n: 10 },
      ]);
      const progress = await tx.query<{ current_stage: number }>(
        "select current_stage from public.stage_progress where child_id = $1",
        [child],
      );
      expect(progress.rows[0].current_stage).toBe(2);
    });
  });
});

describe("isolation", () => {
  it("another SLP cannot read or change the session's live state", async () => {
    const sessionId = await runAs(db, slpA, async (tx) => (await newSession(tx)).id, {
      persist: true,
    });
    await runAs(db, slpB, async (tx) => {
      const r = await tx.query(
        "update public.session set current_item_id = $1, status = 'live' where id = $2",
        [itemStage2, sessionId],
      );
      expect(r.affectedRows).toBe(0);
      const { rows } = await tx.query("select pair_code from public.session where id = $1", [
        sessionId,
      ]);
      expect(rows).toHaveLength(0);
    });
  });
});

describe("clip audio storage", () => {
  it("has a public mascot-clips bucket for audio only", async () => {
    const { rows } = await db.query<{ public: boolean; allowed_mime_types: string[] }>(
      "select public, allowed_mime_types from storage.buckets where id = 'mascot-clips'",
    );
    expect(rows[0].public).toBe(true);
    expect(rows[0].allowed_mime_types.every((t) => t.startsWith("audio/"))).toBe(true);
  });
});
