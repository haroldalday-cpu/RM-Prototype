// @vitest-environment node
/**
 * Session report rules in the database (PRD F7, principle 3, section 11).
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSlp, createTestDb, runAs, SOUND_P } from "./harness";

let db: PGlite;
let slpA: string;
let slpB: string;
let child: string;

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
           values ('C-0601', 5, true, true) returning id`,
        )
      ).rows[0].id,
    { persist: true },
  );
}, 60_000);

afterAll(async () => {
  await db?.close();
});

async function session(tx: Transaction, status: "setup" | "live" | "ended") {
  const { rows } = await tx.query<{ id: string }>(
    "insert into public.session (child_id, target_sound_id) values ($1, $2) returning id",
    [child, SOUND_P],
  );
  const id = rows[0].id;
  if (status !== "setup") {
    await tx.query("update public.session set status = $2 where id = $1", [id, status]);
  }
  return id;
}

const draft = (tx: Transaction, sessionId: string, extra = "") =>
  tx.query<{ id: string; status: string; draft_generated_at: string; approved_at: string | null }>(
    `insert into public.report (session_id, draft_text${extra ? ", draft_generated_at" : ""})
     values ($1, 'SESSION REPORT' ${extra ? ", $2" : ""})
     returning id, status, draft_generated_at, approved_at`,
    extra ? [sessionId, extra] : [sessionId],
  );

describe("drafting", () => {
  it("is refused while the session is in setup or live", async () => {
    for (const status of ["setup", "live"] as const) {
      await expect(
        runAs(db, slpA, async (tx) => draft(tx, await session(tx, status))),
        status,
      ).rejects.toThrow(/only after the session has ended/);
    }
  });

  it("saves a draft for an ended session and stamps the time itself", async () => {
    await runAs(db, slpA, async (tx) => {
      const { rows } = await draft(tx, await session(tx, "ended"), "2000-01-01T00:00:00Z");
      expect(rows[0].status).toBe("draft");
      expect(rows[0].approved_at).toBeNull();
      expect(new Date(rows[0].draft_generated_at).getFullYear()).toBeGreaterThan(2000);
    });
  });

  it("allows one report per session", async () => {
    await expect(
      runAs(db, slpA, async (tx) => {
        const s = await session(tx, "ended");
        await draft(tx, s);
        await draft(tx, s);
      }),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe("editing and approval", () => {
  it("keeps edits as a draft until approved, then freezes the report", async () => {
    await runAs(db, slpA, async (tx) => {
      const s = await session(tx, "ended");
      const id = (await draft(tx, s)).rows[0].id;

      await tx.query(
        "update public.report set final_text = 'Edited.', edit_seconds = 30 where id = $1",
        [id],
      );
      let r = (
        await tx.query<{ status: string; approved_at: string | null; edit_seconds: number }>(
          "select status, approved_at, edit_seconds from public.report where id = $1",
          [id],
        )
      ).rows[0];
      expect(r).toMatchObject({ status: "draft", approved_at: null, edit_seconds: 30 });

      await tx.query(
        "update public.report set final_text = 'Final.', edit_seconds = 75, status = 'approved' where id = $1",
        [id],
      );
      r = (
        await tx.query<{ status: string; approved_at: string | null; edit_seconds: number }>(
          "select status, approved_at, edit_seconds from public.report where id = $1",
          [id],
        )
      ).rows[0];
      expect(r.status).toBe("approved");
      expect(r.approved_at).not.toBeNull();

      await expect(
        tx.query("update public.report set status = 'draft' where id = $1", [id]),
      ).rejects.toThrow(/approved report cannot be changed/);
    });
  });

  it("logs report_generated and report_approved for the SLP's own session only", async () => {
    const s = await runAs(db, slpA, (tx) => session(tx, "ended"), { persist: true });
    await runAs(db, slpA, async (tx) => {
      for (const type of ["report_generated", "report_approved"]) {
        await tx.query(
          "insert into public.event_log (session_id, type, payload) values ($1, $2, '{}')",
          [s, type],
        );
      }
    });
    await expect(
      runAs(db, slpB, (tx) =>
        tx.query(
          "insert into public.event_log (session_id, type) values ($1, 'report_generated')",
          [s],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("hides one SLP's reports from another and refuses their drafts", async () => {
    const s = await runAs(
      db,
      slpA,
      async (tx) => {
        const id = await session(tx, "ended");
        await draft(tx, id);
        return id;
      },
      { persist: true },
    );
    await runAs(db, slpB, async (tx) => {
      const { rows } = await tx.query("select id from public.report where session_id = $1", [s]);
      expect(rows).toHaveLength(0);
      const upd = await tx.query(
        "update public.report set final_text = 'x', status = 'approved' where session_id = $1",
        [s],
      );
      expect(upd.affectedRows).toBe(0);
    });
  });
});
