import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${PORT}`;

// Without a real Supabase stack, give the app placeholder settings so pages and
// the proxy run; specs that need a database skip unless E2E_SUPABASE is set.
const placeholderSupabase: Record<string, string> = process.env.E2E_SUPABASE
  ? {}
  : {
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-placeholder-anon-key",
    };

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    // SLP view is laptop-first.
    { name: "slp-desktop", use: { ...devices["Desktop Chrome"] } },
    // Child view is tablet-first.
    { name: "child-tablet", use: { ...devices["Galaxy Tab S4"] } },
  ],
  webServer: {
    command: `npm run build && npm run start -- --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: { ...(process.env as Record<string, string>), ...placeholderSupabase },
  },
});
