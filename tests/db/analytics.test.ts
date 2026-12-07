// @vitest-environment node
/**
 * Progress analytics (PRD F8) against the database: the demo seed, the
 * trend and plateau rules on that data as RLS returns it, and the
 * prediction table rules (section 11).
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RatingCode } from "@/config/rating-scale";
import { trainingRows } from "@/lib/analytics/features";
import { toPoints, trendPrediction, type SessionPoint } from "@/lib/analytics/trend";
import { createSlp, createTestDb, runAs, SOUND_P } from "./harness";

const DEMO_SLP = "20000000-0000-4000-8000-000000000001";

let db: PGlite;
let otherSlp: string;

beforeAll(async () => {
  db = await createTestDb({ demo: true });
  otherSlp = await createSlp(db);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

/** What the app's loadSeries reads, as the signed-in SLP. */
async function seriesAs(tx: Transaction): Promise<Map<string, SessionPoint[]>> {
  const { rows } = await tx.query<{
    alias_code: string;
    target_sound_id: string;
    session_id: string;
    started_at: string;
    stage: number;
    rating: RatingCode;
  }>(
    `select c.alias_code, s.target_sound_id, s.id as session_id, s.started_at::text as started_at,
            t.stage, t.rating
       from public.session s
       join public.child c on c.id = s.child_id
       join public.trial t on t.session_id = s.id
      where s.status = 'ended'`,
  );
  const bySession = new Map<
    string,
    { key: string; startedAt: string; trials: { stage: number; rating: RatingCode }[] }
  >();
  for (const r of rows) {
    const entry = bySession.get(r.session_id) ?? {
      key: `${r.alias_code}|${r.target_sound_id}`,
      startedAt: new Date(r.started_at).toISOString(),
      trials: [],
    };
    entry.trials.push({ stage: r.stage, rating: r.rating });
    bySession.set(r.session_id, entry);
  }
  const out = new Map<string, SessionPoint[]>();
  const histories = new Map<string, Parameters<typeof toPoints>[0]>();
  for (const [sessionId, e] of bySession) {
    histories.set(e.key, [
      ...(histories.get(e.key) ?? []),
      { sessionId, startedAt: e.startedAt, trials: e.trials },
    ]);
  }
  for (const [key, h] of histories) out.set(key, toPoints(h));
  return out;
}

const percents = (points: SessionPoint[] | undefined) =>
  (points ?? []).map((p) => p.percentCorrect);
const forChild = (series: Map<string, SessionPoint[]>, alias: string) =>
  [...series.entries()].find(([k]) => k.startsWith(`${alias}|`))?.[1];

describe("demo seed", () => {
  it("gives the demo SLP 8 children with ended, rated sessions", async () => {
    const { rows } = await runAs(db, DEMO_SLP, (tx) =>
      tx.query<{ alias_code: string; sessions: number }>(
        `select c.alias_code, count(*)::int as sessions
           from public.child c join public.session s on s.child_id = c.id
          where s.status = 'ended' group by 1 order by 1`,
      ),
    );
    expect(rows.map((r) => r.alias_code)).toEqual([
      "C-9001",
      "C-9002",
      "C-9003",
      "C-9004",
      "C-9005",
      "C-9006",
      "C-9007",
      "C-9008",
    ]);
    expect(rows[1].sessions).toBe(3);
  });

  it("makes the demo SLP a reviewer with one clip waiting for review", async () => {
    const { rows } = await runAs(db, DEMO_SLP, (tx) =>
      tx.query<{ text: string; slp_approved: boolean; reviewer: boolean }>(
        `select ci.text, mc.slp_approved,
                (select can_review_content from public.slp where id = auth.uid()) as reviewer
           from public.content_item ci join public.mascot_clip mc on mc.id = ci.clip_id
          where not mc.slp_approved`,
      ),
    );
    expect(rows).toEqual([{ text: "pah", slp_approved: false, reviewer: true }]);
  });

  it("is invisible to other SLPs", async () => {
    const { rows } = await runAs(db, otherSlp, (tx) =>
      tx.query("select id from public.child where alias_code like 'C-90%'"),
    );
    expect(rows).toHaveLength(0);
  });
});

describe("F8 done-when on seeded data", () => {
  it("shows a trend after 3 sessions and flags the seeded plateau", async () => {
    const series = await runAs(db, DEMO_SLP, seriesAs);

    const plateau = forChild(series, "C-9001");
    expect(percents(plateau)).toEqual([30, 40, 50, 60, 65, 65, 60, 65]);
    const p = trendPrediction(percents(plateau))!;
    expect(p.plateau).toBe(true);
    expect(p.method).toBe("trend");

    const three = forChild(series, "C-9002");
    const t = trendPrediction(percents(three))!;
    expect(t).not.toBeNull();
    expect(t.direction).toBe("improving");
    expect(t.plateau).toBe(false);

    // Enough session-to-next-session pairs for the ML method.
    expect(trainingRows([...series.values()]).length).toBeGreaterThanOrEqual(30);
  });

  it("records stage changes for the template and the chart", async () => {
    const { rows } = await runAs(db, DEMO_SLP, (tx) =>
      tx.query("select payload from public.event_log where type = 'stage_advanced'"),
    );
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe("prediction rules", () => {
  async function demoSession(tx: Transaction, alias: string) {
    return (
      await tx.query<{ id: string; child_id: string; target_sound_id: string }>(
        `select s.id, s.child_id, s.target_sound_id from public.session s
           join public.child c on c.id = s.child_id
          where c.alias_code = $1 order by s.started_at desc limit 1`,
        [alias],
      )
    ).rows[0];
  }

  const insert = (
    tx: Transaction,
    s: { child_id: string; target_sound_id: string },
    last: string,
  ) =>
    tx.query<{ id: string }>(
      `insert into public.prediction (child_id, target_sound_id, method, trend_slope, predicted_next,
                                      plateau_flag, confidence, last_session_id, sessions_used)
       values ($1, $2, 'trend', 4.5, 68, true, 'moderate', $3, 8) returning id`,
      [s.child_id, s.target_sound_id, last],
    );

  it("stores one prediction per latest session, tied to the same child and sound", async () => {
    await runAs(db, DEMO_SLP, async (tx) => {
      const s = await demoSession(tx, "C-9001");
      await insert(tx, s, s.id);
      await expect(insert(tx, s, s.id)).rejects.toThrow(/duplicate key/);
    });
    await expect(
      runAs(db, DEMO_SLP, async (tx) => {
        const a = await demoSession(tx, "C-9001");
        const b = await demoSession(tx, "C-9002");
        await insert(tx, a, b.id);
      }),
    ).rejects.toThrow(/same child and sound/);
  });

  it("lets the SLP stamp only seen_by_slp_at, and log prediction_viewed", async () => {
    await runAs(db, DEMO_SLP, async (tx) => {
      const s = await demoSession(tx, "C-9001");
      const id = (await insert(tx, s, s.id)).rows[0].id;
      await tx.query("update public.prediction set seen_by_slp_at = now() where id = $1", [id]);
      await tx.query(
        "insert into public.event_log (type, payload) values ('prediction_viewed', jsonb_build_object('prediction_id', $1::text))",
        [id],
      );
      // Last: a refused statement aborts the transaction.
      await expect(
        tx.query("update public.prediction set plateau_flag = false where id = $1", [id]),
      ).rejects.toThrow(/permission denied/);
    });
  });

  it("refuses predictions for another SLP's child", async () => {
    const s = await runAs(db, DEMO_SLP, (tx) => demoSession(tx, "C-9001"));
    await expect(
      runAs(db, otherSlp, (tx) =>
        tx.query(
          "insert into public.prediction (child_id, target_sound_id, method) values ($1, $2, 'trend')",
          [s.child_id, SOUND_P],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
