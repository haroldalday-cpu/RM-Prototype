import "server-only";
import { createClient } from "@/lib/supabase/server";
import { RESEARCH_READS } from "./columns";
import type { ResearchSource } from "./dataset";

/**
 * Reads the rows for the research export through the signed-in SLP's
 * session, so RLS limits child data to their own children.
 */

const PAGE = 1000;

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function readAll(supabase: Supabase, table: string, columns: string): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not load ${table}: ${error.message}`);
    out.push(...data);
    if (data.length < PAGE) break;
  }
  return out;
}

export async function loadResearchSource(): Promise<ResearchSource> {
  const supabase = await createClient();
  const entries = await Promise.all(
    Object.entries(RESEARCH_READS).map(
      async ([key, { table, columns }]) => [key, await readAll(supabase, table, columns)] as const,
    ),
  );
  return Object.fromEntries(entries) as ResearchSource;
}
