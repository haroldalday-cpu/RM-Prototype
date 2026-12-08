// @vitest-environment node
/**
 * Row Level Security tests (PRD F1 "Done when", F9, principle 5).
 * Each SLP sees and changes only their own children and everything linked to them.
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSlp, createTestDb, runAs, SOUND_P, SOUND_S } from "./harness";

let db: PGlite;
let slpA: string;
let slpB: string;
let reviewer: string;
let childA: string;
let sessionA: string;
/** An ended session of SLP A's, with a draft report. */
let reportSession: string;
let usableItemP: string; // /p/ item with an approved clip
let pendingItemP: string; // /p/ item with no clip
let usableItemS: string; // /s/ item with an approved clip
let clipP: string;

async function one<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await tx.query<T>(sql, params);
  return rows[0];
}

async function count(tx: Transaction, table: string): Promise<number> {
  return (await one<{ n: number }>(tx, `select count(*)::int as n from ${table}`)).n;
}

beforeAll(async () => {
  db = await createTestDb();
  slpA = await createSlp(db);
  slpB = await createSlp(db);
  reviewer = await createSlp(db, { reviewer: true });

  // Two items get approved clips (setup as superuser = server script).
  const items = await db.query<{ id: string; target_sound_id: string }>(
    `select distinct on (target_sound_id) id, target_sound_id from public.content_item
     where target_sound_id in ($1, $2) and stage = 1 order by target_sound_id`,
    [SOUND_P, SOUND_S],
  );
  usableItemP = items.rows.find((r) => r.target_sound_id === SOUND_P)!.id;
  usableItemS = items.rows.find((r) => r.target_sound_id === SOUND_S)!.id;
  // An item added after seeding has no clip, so it is pending approval.
  pendingItemP = (
    await db.query<{ id: string }>(
      "insert into public.content_item (target_sound_id, stage, text) values ($1, 2, 'po') returning id",
      [SOUND_P],
    )
  ).rows[0].id;

  for (const itemId of [usableItemP, usableItemS]) {
    const clip = (
      await db.query<{ id: string }>(
        `insert into public.mascot_clip (ssml, audio_path, tongue_view_key)
         values ('<speak/>', 'clips/test.mp3', 'bilabial-stop') returning id`,
      )
    ).rows[0].id;
    await db.query("update public.content_item set clip_id = $1 where id = $2", [clip, itemId]);
    await runAs(
      db,
      reviewer,
      (tx) => tx.query("select public.review_clip($1, 'approved')", [clip]),
      {
        persist: true,
      },
    );
    if (itemId === usableItemP) clipP = clip;
  }

  childA = await runAs(
    db,
    slpA,
    async (tx) =>
      (
        await one<{ id: string }>(
          tx,
          `insert into public.child (alias_code, age_years, exclusion_confirmed, consent_on_file)
           values ('C-0101', 5, true, true) returning id`,
        )
      ).id,
    { persist: true },
  );

  sessionA = await runAs(
    db,
    slpA,
    async (tx) => {
      const s = await one<{ id: string }>(
        tx,
        "insert into public.session (child_id, target_sound_id, status) values ($1, $2, 'live') returning id",
        [childA, SOUND_P],
      );
      await tx.query(
        "insert into public.trial (session_id, content_item_id, stage, rating) values ($1, $2, 1, 'correct')",
        [s.id, usableItemP],
      );
      await tx.query(
        "insert into public.stage_progress (child_id, target_sound_id, current_stage) values ($1, $2, 1)",
        [childA, SOUND_P],
      );
      await tx.query(
        "insert into public.prediction (child_id, target_sound_id, method, predicted_next) values ($1, $2, 'trend', 60)",
        [childA, SOUND_P],
      );
      await tx.query(
        "insert into public.event_log (session_id, type) values ($1, 'session_started')",
        [s.id],
      );
      return s.id;
    },
    { persist: true },
  );
  reportSession = await runAs(
    db,
    slpA,
    async (tx) => {
      const s = await one<{ id: string }>(
        tx,
        "insert into public.session (child_id, target_sound_id) values ($1, $2) returning id",
        [childA, SOUND_P],
      );
      await tx.query("update public.session set status = 'ended' where id = $1", [s.id]);
      await tx.query("insert into public.report (session_id, draft_text) values ($1, 'Draft.')", [
        s.id,
      ]);
      return s.id;
    },
    { persist: true },
  );
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const CHILD_LINKED_TABLES = [
  "public.child",
  "public.session",
  "public.trial",
  "public.stage_progress",
  "public.prediction",
  "public.report",
  "public.event_log",
];

describe("RLS: every table", () => {
  it("has row level security enabled on every public table", async () => {
    const { rows } = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("tests isolation on every table that links to a child, session or SLP (F9)", async () => {
    // A new table with child data must be added to CHILD_LINKED_TABLES, so it is tested below.
    const { rows } = await db.query<{ t: string }>(
      `select distinct 'public.' || c.table_name as t from information_schema.columns c
       join information_schema.tables t
         on t.table_schema = c.table_schema and t.table_name = c.table_name
       where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
         and c.column_name in ('child_id', 'session_id', 'slp_id')
       order by 1`,
    );
    const linked = rows.map((r) => r.t);
    expect(linked.length).toBeGreaterThan(0);
    for (const t of linked) expect(CHILD_LINKED_TABLES, t).toContain(t);
  });

  it("runs every view with the caller's permissions, so views cannot bypass RLS", async () => {
    const { rows } = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'v'
         and not coalesce('security_invoker=true' = any (c.reloptions), false)`,
    );
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("has no column for a child's real name (principle 5, F9)", async () => {
    const { rows } = await db.query<{ col: string }>(
      `select table_name || '.' || column_name as col from information_schema.columns
       where table_schema = 'public' and column_name ~* 'name'
       order by 1`,
    );
    // Only the SLP's own name; children are stored by alias code.
    expect(rows.map((r) => r.col)).toEqual(["slp.full_name"]);
  });
});

describe("RLS: SLP isolation", () => {
  it("lets the owner see their child-linked rows", async () => {
    await runAs(db, slpA, async (tx) => {
      for (const table of CHILD_LINKED_TABLES) {
        expect(await count(tx, table), table).toBeGreaterThan(0);
      }
    });
  });

  it("hides every child-linked row from another SLP", async () => {
    await runAs(db, slpB, async (tx) => {
      for (const table of CHILD_LINKED_TABLES) {
        expect(await count(tx, table), table).toBe(0);
      }
    });
  });

  it("shows an SLP only their own slp row", async () => {
    await runAs(db, slpB, async (tx) => {
      const { rows } = await tx.query<{ id: string }>("select id from public.slp");
      expect(rows.map((r) => r.id)).toEqual([slpB]);
    });
  });

  it("does not let another SLP update or delete the owner's rows", async () => {
    await runAs(db, slpB, async (tx) => {
      const upd = await tx.query("update public.child set notes = 'x' where id = $1", [childA]);
      expect(upd.affectedRows).toBe(0);
      const upd2 = await tx.query("update public.session set remarks = 'x' where id = $1", [
        sessionA,
      ]);
      expect(upd2.affectedRows).toBe(0);
      const del = await tx.query("delete from public.trial where session_id = $1", [sessionA]);
      expect(del.affectedRows).toBe(0);
    });
  });

  it("does not let an SLP create a child for another SLP", async () => {
    await expect(
      runAs(db, slpB, (tx) =>
        tx.query(
          `insert into public.child (slp_id, alias_code, age_years, exclusion_confirmed, consent_on_file)
           values ($1, 'C-0102', 5, true, true)`,
          [slpA],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("does not let an SLP move their child to another SLP", async () => {
    await expect(
      runAs(db, slpA, (tx) =>
        tx.query("update public.child set slp_id = $1 where id = $2", [slpB, childA]),
      ),
    ).rejects.toThrow(/row-level security|violates foreign key/);
  });

  it("does not let an SLP open a session for another SLP's child", async () => {
    await expect(
      runAs(db, slpB, (tx) =>
        tx.query("insert into public.session (child_id, target_sound_id) values ($1, $2)", [
          childA,
          SOUND_P,
        ]),
      ),
    ).rejects.toThrow(/foreign key|row-level security/);
  });

  it("does not let an SLP add trials, reports, progress or predictions for another SLP", async () => {
    const attempts: [string, unknown[]][] = [
      [
        "insert into public.trial (session_id, content_item_id, stage, rating) values ($1, $2, 1, 'correct')",
        [sessionA, usableItemP],
      ],
      ["insert into public.report (session_id, draft_text) values ($1, 'x')", [reportSession]],
      [
        "insert into public.stage_progress (child_id, target_sound_id, current_stage) values ($1, $2, 2)",
        [childA, SOUND_S],
      ],
      [
        "insert into public.prediction (child_id, target_sound_id, method) values ($1, $2, 'trend')",
        [childA, SOUND_P],
      ],
      ["insert into public.event_log (session_id, type) values ($1, 'trial_rated')", [sessionA]],
      ["insert into public.event_log (slp_id, type) values ($1, 'trial_rated')", [slpA]],
    ];
    for (const [sql, params] of attempts) {
      await expect(
        runAs(db, slpB, (tx) => tx.query(sql, params)),
        sql,
      ).rejects.toThrow(/row-level security|duplicate key/);
    }
  });
});

describe("RLS: anon (child device, signed out)", () => {
  it("cannot read any table", async () => {
    for (const table of [
      ...CHILD_LINKED_TABLES,
      "public.slp",
      "public.content_item",
      "public.mascot_clip",
    ]) {
      await expect(
        runAs(db, null, (tx) => count(tx, table)),
        table,
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("cannot call database functions", async () => {
    await expect(
      runAs(db, null, (tx) => tx.query("select public.next_alias_code()")),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("Privilege limits for SLPs", () => {
  it("cannot grant themselves content-reviewer rights", async () => {
    await expect(
      runAs(db, slpA, (tx) =>
        tx.query("update public.slp set can_review_content = true where id = $1", [slpA]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("can update their own name and license number", async () => {
    await runAs(db, slpA, async (tx) => {
      const r = await tx.query("update public.slp set full_name = 'New Name' where id = $1", [
        slpA,
      ]);
      expect(r.affectedRows).toBe(1);
    });
  });

  it("cannot approve a clip directly, only through review_clip()", async () => {
    await expect(
      runAs(db, reviewer, (tx) => tx.query("update public.mascot_clip set slp_approved = true")),
    ).rejects.toThrow(/permission denied/);
  });

  it("cannot delete or edit the evaluation log", async () => {
    await expect(runAs(db, slpA, (tx) => tx.query("delete from public.event_log"))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      runAs(db, slpA, (tx) => tx.query("update public.event_log set payload = '{}'")),
    ).rejects.toThrow(/permission denied/);
  });

  it("can mark a prediction as seen but not rewrite it", async () => {
    await runAs(db, slpA, async (tx) => {
      const r = await tx.query("update public.prediction set seen_by_slp_at = now()");
      expect(r.affectedRows).toBe(1);
    });
    await expect(
      runAs(db, slpA, (tx) => tx.query("update public.prediction set plateau_flag = true")),
    ).rejects.toThrow(/permission denied/);
  });

  it("must stamp stage advances with their own id", async () => {
    await expect(
      runAs(db, slpA, (tx) =>
        tx.query(
          "update public.stage_progress set current_stage = 2, advanced_by = $1 where child_id = $2",
          [slpB, childA],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await runAs(db, slpA, async (tx) => {
      const r = await tx.query(
        "update public.stage_progress set current_stage = 2, advanced_by = $1, advanced_at = now() where child_id = $2",
        [slpA, childA],
      );
      expect(r.affectedRows).toBe(1);
    });
  });
});

describe("Mascot clip approval gate (principle 3, F4)", () => {
  it("rejects review by an SLP without can_review_content", async () => {
    await expect(
      runAs(db, slpA, (tx) => tx.query("select public.review_clip($1, 'approved')", [clipP])),
    ).rejects.toThrow(/Only content reviewers/);
  });

  it("requires a note to reject, and logs every decision", async () => {
    await expect(
      runAs(db, reviewer, (tx) =>
        tx.query("select public.review_clip($1, 'rejected', '  ')", [clipP]),
      ),
    ).rejects.toThrow(/needs a note/);

    await runAs(db, reviewer, async (tx) => {
      await tx.query("select public.review_clip($1, 'rejected', 'Tongue too far back')", [clipP]);
      const clip = await one<{ slp_approved: boolean; approved_at: string | null }>(
        tx,
        "select slp_approved, approved_at from public.mascot_clip where id = $1",
        [clipP],
      );
      expect(clip).toEqual({ slp_approved: false, approved_at: null });
      const { rows } = await tx.query<{ decision: string; note: string | null }>(
        "select decision, note from public.clip_review where clip_id = $1 order by reviewed_at, decision",
        [clipP],
      );
      expect(rows.map((r) => r.decision).sort()).toEqual(["approved", "rejected"]);
      expect(rows.find((r) => r.decision === "rejected")?.note).toBe("Tongue too far back");
    });
  });

  it("withdraws approval when the clip's audio changes", async () => {
    await db.transaction(async (tx) => {
      await tx.query("update public.mascot_clip set audio_path = 'clips/new.mp3' where id = $1", [
        clipP,
      ]);
      const clip = await one<{ slp_approved: boolean }>(
        tx,
        "select slp_approved from public.mascot_clip where id = $1",
        [clipP],
      );
      expect(clip.slp_approved).toBe(false);
      await tx.rollback();
    });
  });
});

describe("Trials use only approved content (F3)", () => {
  it("blocks an item whose clip is pending approval", async () => {
    await expect(
      runAs(db, slpA, (tx) =>
        tx.query(
          "insert into public.trial (session_id, content_item_id, stage, rating) values ($1, $2, 2, 'correct')",
          [sessionA, pendingItemP],
        ),
      ),
    ).rejects.toThrow(/pending approval/);
  });

  it("blocks an item for a different target sound", async () => {
    await expect(
      runAs(db, slpA, (tx) =>
        tx.query(
          "insert into public.trial (session_id, content_item_id, stage, rating) values ($1, $2, 1, 'correct')",
          [sessionA, usableItemS],
        ),
      ),
    ).rejects.toThrow(/target sound/);
  });

  it("rejects a rating code outside the scale", async () => {
    await expect(
      runAs(db, slpA, (tx) =>
        tx.query(
          "insert into public.trial (session_id, content_item_id, stage, rating) values ($1, $2, 1, 'good')",
          [sessionA, usableItemP],
        ),
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("Report approval gate (principle 3, F7)", () => {
  it("cannot be created already approved", async () => {
    await expect(
      runAs(db, slpA, async (tx) => {
        const s = await one<{ id: string }>(
          tx,
          "insert into public.session (child_id, target_sound_id) values ($1, $2) returning id",
          [childA, SOUND_P],
        );
        await tx.query(
          "insert into public.report (session_id, draft_text, final_text, status) values ($1, 'd', 'f', 'approved')",
          [s.id],
        );
      }),
    ).rejects.toThrow(/created as a draft/);
  });

  it("needs final text to approve, stamps approval time, then freezes", async () => {
    await expect(
      runAs(db, slpA, (tx) =>
        tx.query("update public.report set status = 'approved' where session_id = $1", [
          reportSession,
        ]),
      ),
    ).rejects.toThrow(/report_approved_complete/);

    await expect(
      runAs(db, slpA, (tx) =>
        tx.query("update public.report set draft_text = 'rewritten' where session_id = $1", [
          reportSession,
        ]),
      ),
    ).rejects.toThrow(/generated draft cannot be changed/);

    await runAs(db, slpA, async (tx) => {
      await tx.query(
        `update public.report set final_text = 'Final.', status = 'approved', edit_seconds = 42
         where session_id = $1`,
        [reportSession],
      );
      const r = await one<{ approved_at: string | null; draft_text: string }>(
        tx,
        "select approved_at, draft_text from public.report where session_id = $1",
        [reportSession],
      );
      expect(r.approved_at).not.toBeNull();
      expect(r.draft_text).toBe("Draft.");

      await expect(
        tx.query("update public.report set final_text = 'Changed.' where session_id = $1", [
          reportSession,
        ]),
      ).rejects.toThrow(/approved report cannot be changed/);
    });
  });
});
