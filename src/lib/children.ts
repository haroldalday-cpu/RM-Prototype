import "server-only";
import { createClient } from "@/lib/supabase/server";

/** A child profile as the SLP sees it. There is no name field, by design. */
export type ChildRow = {
  id: string;
  alias_code: string;
  age_years: number;
  repair_date: string | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
};

const COLUMNS = "id, alias_code, age_years, repair_date, notes, archived_at, created_at";

/** The signed-in SLP's children. RLS limits the rows to their own. */
export async function listChildren(opts: { archived: boolean }): Promise<ChildRow[]> {
  const supabase = await createClient();
  let query = supabase.from("child").select(COLUMNS).order("alias_code");
  query = opts.archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load children: ${error.message}`);
  return data as ChildRow[];
}

export async function getChild(id: string): Promise<ChildRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("child").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) {
    if (error.code === "22P02") return null; // not a uuid
    throw new Error(`Could not load child: ${error.message}`);
  }
  return data as ChildRow | null;
}

/** Next free-looking alias code from the shared sequence, e.g. C-0007. */
export async function suggestAliasCode(): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("next_alias_code");
  if (error) throw new Error(`Could not suggest an alias code: ${error.message}`);
  return data as string;
}
