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

| Script                                      | What it does                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run dev`                               | Dev server                                                                                        |
| `npm run lint` / `typecheck` / `format`     | ESLint, `tsc --noEmit`, Prettier                                                                  |
| `npm test`                                  | Vitest unit tests, including PRD guardrails (no microphone, no "game" wording)                    |
| `npm run test:e2e`                          | Playwright: builds, serves on port 3100, runs desktop and tablet projects                         |
| `E2E_SUPABASE=1 npm run test:e2e`           | Also runs the full sign-up and child-profile flow; needs a running Supabase stack in `.env.local` |
| `npm run ci`                                | Everything CI runs (same as `.github/workflows/ci.yml`)                                           |
| `npm run db:start` / `db:stop` / `db:reset` | Local Supabase stack                                                                              |

## Layout

- `src/app/` routes (`/slp/...` therapist interface, `/child/[pairCode]` child view, from milestone 3 and 5)
- `src/lib/supabase/` browser, server and proxy clients
- `src/proxy.ts` refreshes the SLP auth session (Next 16 name for middleware)
- `src/config/` configurable clinical settings (rating scale)
- `supabase/migrations/` schema and Row Level Security; `supabase/seed.sql` placeholder sounds and items
- `tests/unit/`, `tests/db/`, `e2e/` tests

## Database tests without Docker

`tests/db/` runs the real migrations and seed in [PGlite](https://pglite.dev) (Postgres in-process)
on top of `tests/db/supabase-stub.sql`, a small stand-in for Supabase's `auth` schema and roles.
That is how the RLS tests run in `npm test` and CI. The stub is not Supabase: before relying on a
change in production, also apply the migrations to a real Supabase stack (`npm run db:reset`).
