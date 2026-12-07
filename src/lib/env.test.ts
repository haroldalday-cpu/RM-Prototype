import { describe, expect, it } from "vitest";
import { readSupabasePublicEnv } from "./env";

describe("readSupabasePublicEnv", () => {
  it("returns null when either value is missing or blank", () => {
    expect(readSupabasePublicEnv({})).toBeNull();
    expect(readSupabasePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: "http://x" })).toBeNull();
    expect(
      readSupabasePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: " ", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k" }),
    ).toBeNull();
  });

  it("returns trimmed values when both are set", () => {
    expect(
      readSupabasePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: " http://127.0.0.1:54321 ",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "key",
      }),
    ).toEqual({ url: "http://127.0.0.1:54321", anonKey: "key" });
  });
});
