// @vitest-environment node
/**
 * The research export (F9, section 11) against the database: the exact
 * columns the app reads, as RLS returns them for the demo SLP and for
 * another SLP.
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RESEARCH_READS } from "@/lib/research/columns";
import { buildResearchExport, type ResearchSource } from "@/lib/research/dataset";
import { createSlp, createTestDb, runAs } from "./harness";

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

/** Dates as PostgREST returns them: ISO strings; dates as YYYY-MM-DD. */
function asJson(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  return value;
}

/** What loadResearchSource reads, through RLS as the given SLP. */
async function sourceAs(tx: Transaction): Promise<ResearchSource> {
  const out: Record<string, unknown[]> = {};
  for (const [key, { table, columns }] of Object.entries(RESEARCH_READS)) {
    const { rows } = await tx.query<Record<string, unknown>>(
      `select ${columns} from public.${table} order by id`,
    );
    out[key] = rows.map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => [
          k,
          k === "repair_date" && v instanceof Date ? v.toISOString().slice(0, 10) : asJson(v),
        ]),
      ),
    );
  }
  return out as ResearchSource;
}

describe("research export from the database", () => {
  it("exports the demo SLP's data with no alias codes or notes", async () => {
    await runAs(db, DEMO_SLP, async (tx) => {
      const { rows: aliases } = await tx.query<{ alias_code: string; notes: string | null }>(
        "select alias_code, notes from public.child",
      );
      const { files, summary } = buildResearchExport(await sourceAs(tx));
      const all = files.map((f) => f.content).join("\n");

      expect(summary.participants).toBe(8);
      expect(summary.sessionsEnded).toBeGreaterThanOrEqual(8 + 3 + 6 * 8);
      expect(summary.trials).toBeGreaterThan(0);
      for (const { alias_code, notes } of aliases) {
        expect(all).not.toContain(alias_code);
        if (notes) expect(all).not.toContain(notes);
      }
      expect(all).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
      expect(all).not.toContain("demo-slp@example.test");
      // The demo stage advance is in the event log export.
      expect(summary.events.stage_advanced).toBeGreaterThan(0);
    });
  });

  it("compares a stored prediction with the next session (mean absolute error)", async () => {
    await runAs(db, DEMO_SLP, async (tx) => {
      // C-9001's sessions run 30 40 50 60 65 65 60 65: predict session 8 from session 7.
      const { rows } = await tx.query<{ id: string; child_id: string; target_sound_id: string }>(
        `select s.id, s.child_id, s.target_sound_id from public.session s
         join public.child c on c.id = s.child_id
         where c.alias_code = 'C-9001' and s.status = 'ended'
         order by s.started_at`,
      );
      expect(rows).toHaveLength(8);
      await tx.query(
        `insert into public.prediction (child_id, target_sound_id, method, trend_slope,
           predicted_next, plateau_flag, confidence, last_session_id, sessions_used)
         values ($1, $2, 'trend', 4.5, 72, true, 'medium', $3, 7)`,
        [rows[6].child_id, rows[6].target_sound_id, rows[6].id],
      );
      const { summary } = buildResearchExport(await sourceAs(tx));
      expect(summary.predictions).toMatchObject({ total: 1, withActual: 1, mae: 7 });
    });
  });

  it("gives another SLP an export with none of the demo data", async () => {
    await runAs(db, otherSlp, async (tx) => {
      const { files, summary } = buildResearchExport(await sourceAs(tx));
      expect(summary).toMatchObject({ participants: 0, sessionsEnded: 0, trials: 0 });
      expect(summary.predictions.total).toBe(0);
      expect(summary.events).toEqual({});
      const trials = files.find((f) => f.name === "trials.csv")!.content;
      expect(trials.trim().split("\r\n")).toHaveLength(1); // header only
    });
  });

  it("does not let an anonymous visitor read child data", async () => {
    await runAs(db, null, async (tx) => {
      await expect(tx.query("select id from public.child")).rejects.toThrow(/permission denied/);
    });
  });
});
