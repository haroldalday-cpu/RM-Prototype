/**
 * Runs the real Supabase migrations and seed in PGlite (Postgres in-process),
 * on top of a small stand-in for Supabase's auth schema and roles.
 * Lets RLS tests run in CI without Docker.
 */
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");

/** `demo: true` also loads supabase/seed-demo.sql (demo SLP and synthetic progress data). */
export async function createTestDb(opts: { demo?: boolean } = {}): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(join(__dirname, "supabase-stub.sql"), "utf8"));
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.exec(readFileSync(join(ROOT, "supabase", "seed.sql"), "utf8"));
  if (opts.demo) await db.exec(readFileSync(join(ROOT, "supabase", "seed-demo.sql"), "utf8"));
  return db;
}

let slpCounter = 0;

/** Signs up an SLP the way Supabase Auth does (insert into auth.users). Runs as superuser. */
export async function createSlp(
  db: PGlite,
  opts: { reviewer?: boolean; meta?: Record<string, unknown> } = {},
): Promise<string> {
  slpCounter += 1;
  const meta = {
    full_name: `Test SLP ${slpCounter}`,
    license_no: `PRC-${slpCounter}`,
    ...opts.meta,
  };
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [`slp${slpCounter}@example.test`, JSON.stringify(meta)],
  );
  const id = rows[0].id;
  if (opts.reviewer) {
    await db.query("update public.slp set can_review_content = true where id = $1", [id]);
  }
  return id;
}

type Actor =
  | { role: "authenticated"; uid: string }
  | { role: "anon" }
  /** Server scripts such as the clip pipeline: bypasses RLS, like Supabase's service key. */
  | { role: "service_role" };

/**
 * Runs `fn` as the given actor inside a transaction that is always rolled back,
 * so tests never leak state. Use `persist: true` to commit.
 */
export async function runAs<T>(
  db: PGlite,
  actor: Actor | string | null,
  fn: (tx: Transaction) => Promise<T>,
  opts: { persist?: boolean } = {},
): Promise<T> {
  const who: Actor =
    actor === null
      ? { role: "anon" }
      : typeof actor === "string"
        ? { role: "authenticated", uid: actor }
        : actor;
  let result!: T;
  try {
    await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [
        who.role === "authenticated" ? who.uid : "",
      ]);
      await tx.exec(`set local role ${who.role}`);
      result = await fn(tx);
      if (!opts.persist) throw ROLLBACK;
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
  return result;
}

const ROLLBACK = Symbol("rollback");

export const SOUND_P = "10000000-0000-4000-8000-000000000001";
export const SOUND_S = "10000000-0000-4000-8000-000000000007";
