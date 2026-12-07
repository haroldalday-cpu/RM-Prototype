# Articulation Therapy Tool (prototype)

SLP-guided articulation therapy support for children aged 3 to 7 with repaired cleft lip and palate.
Read [PRD.md](PRD.md) before changing anything; its section 2 principles are non-negotiable.

## Stack

Next.js 16 (App Router, TypeScript, Tailwind CSS 4), Supabase (Postgres, Auth, Realtime, Storage),
Vitest, Playwright.

## Setup

Requires Node 22+ and, for the local database, Docker.

```sh
npm install
npx playwright install chromium
cp .env.example .env.local
npm run db:start      # prints the local Supabase URL and anon key: put them in .env.local
npm run dev           # http://localhost:3000
```

## Scripts

| Script                                      | What it does                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| `npm run dev`                               | Dev server                                                                     |
| `npm run lint` / `typecheck` / `format`     | ESLint, `tsc --noEmit`, Prettier                                               |
| `npm test`                                  | Vitest unit tests, including PRD guardrails (no microphone, no "game" wording) |
| `npm run test:e2e`                          | Playwright: builds, serves on port 3100, runs desktop and tablet projects      |
| `npm run ci`                                | Everything CI runs (same as `.github/workflows/ci.yml`)                        |
| `npm run db:start` / `db:stop` / `db:reset` | Local Supabase stack                                                           |

## Layout

- `src/app/` routes (`/slp/...` therapist interface, `/child/[pairCode]` child view, from milestone 3 and 5)
- `src/lib/supabase/` browser, server and proxy clients
- `src/proxy.ts` refreshes the SLP auth session (Next 16 name for middleware)
- `supabase/` local config, migrations and seed (milestone 2)
- `tests/unit/`, `e2e/` tests
