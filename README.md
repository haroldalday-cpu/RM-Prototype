# Articulation Therapy Tool (prototype)

SLP-guided articulation therapy support for children aged 3 to 7 with repaired cleft lip and palate.
Read [PRD.md](PRD.md) before changing anything; its section 2 principles are non-negotiable.

## Stack

Next.js 16 (App Router, TypeScript, Tailwind CSS 4), Supabase (Postgres, Auth, Realtime, Storage),
Vitest, Playwright. Progress analytics ML method: Python (FastAPI, scikit-learn) in
`services/analytics`, tested with pytest.

## Setup

Requires Node 22+, Python 3.12+ for the analytics service, and, for the local database, Docker.

```sh
npm install
npx playwright install chromium
cp .env.example .env.local
npm run db:start      # prints the local Supabase URL and anon key: put them in .env.local
npm run dev           # http://localhost:3000

# Analytics service (optional: without it the app uses the trend method)
cd services/analytics && python -m venv .venv && .venv/Scripts/python -m pip install -r requirements-dev.txt && cd ../..
npm run analytics:dev # http://127.0.0.1:8000, the ANALYTICS_SERVICE_URL default
```

`npm run db:reset` also loads `supabase/seed-demo.sql`: a local-only demo account
(`demo-slp@example.test` / `demo-password-123`) with synthetic progress data. Child C-9001 shows a
plateau, C-9002 a trend from exactly 3 sessions, and C-9003 to C-9008 give the ML method enough
training rows. The demo account is also a content reviewer, with one clip ("pah") waiting for review.

## Mascot clips (F4)

`npm run clips:build` makes the mascot's model clips: for each item with no clip (or a rejected one) it
builds SSML with an IPA phoneme tag, calls Azure AI Speech, runs
[Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) on the audio for the mouth track,
uploads the WAV to the `mascot-clips` bucket and links a new, **unapproved** clip. A content reviewer
then plays each clip with both mascot views and approves or rejects it at `/slp/library/review`.
Only items with an approved clip can be used in a session.

1. Install Rhubarb Lip Sync (release zip) and put it on `PATH`, or set `RHUBARB_PATH`.
2. In `.env.local` set `SUPABASE_SERVICE_ROLE_KEY`, `TTS_PROVIDER=azure`, `TTS_KEY`, `TTS_REGION` and,
   optionally, `TTS_VOICE` (default `en-US-AnaNeural`).
3. `npm run clips:build -- --dry-run` prints the SSML for every item that needs a clip.
4. `npm run clips:build` (options: `--sound p`, `--item <id>`, `--include-placeholders` to replace the
   seed's placeholder clips, `--limit N`).

Item pronunciation is set in the item form ("Pronunciation in IPA"). Changing an item's text or IPA
unlinks its clip, so the item needs a new clip and approval.

## Research data (F9, section 11)

`/slp/research` ("Research data" in the menu) shows the evaluation numbers: prediction mean
absolute error by method, report edit time and how much SLPs changed the drafts, clip review
decisions, and event log counts. "Download anonymised data" gives a ZIP of CSV files (participants,
sessions, trials, predictions, reports, events, clip reviews) with a `README.txt` that describes
every column.

- Every ID is random and new for each download; alias codes, child notes, session remarks, report
  text and calendar dates are never exported. Days count from the child's first session.
- Each SLP exports only their own children (RLS). For a study with several SLPs, each SLP
  downloads their own export; the random IDs do not collide.
- Download everything for one analysis at once: IDs from two downloads do not match.

## Offline ratings, report PDF, accessibility (milestone 10)

- **Offline queue:** every rating is written to IndexedDB first and removed once the database has
  it. If the SLP device loses its connection, ratings wait there (also across a page reload) and sync
  when the connection returns; the session shows an "Offline, will sync" badge with the count.
  A session cannot be ended while ratings are waiting. Without IndexedDB (some private modes) the
  badge says to keep the page open.
- **Report PDF:** an approved report has "Export as PDF", which opens an A4 print view; the
  browser's "Save as PDF" makes the file (so IPA symbols print correctly). Drafts cannot be exported.
- **Accessibility:** `e2e/a11y.spec.ts` runs axe-core (WCAG 2.1 A and AA) on every page, checks the
  skip link and the child view's 64 px touch targets; `tests/unit/a11y-components.test.tsx` checks
  the main screens as components in `npm test`. The signed-in pages need `E2E_SUPABASE=1`.

## Scripts

| Script                                      | What it does                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run dev`                               | Dev server                                                                                        |
| `npm run lint` / `typecheck` / `format`     | ESLint, `tsc --noEmit`, Prettier                                                                  |
| `npm test`                                  | Vitest unit tests, including PRD guardrails (no microphone, no "game" wording)                    |
| `npm run test:e2e`                          | Playwright: builds, serves on port 3100, runs desktop and tablet projects                         |
| `E2E_SUPABASE=1 npm run test:e2e`           | Also runs the full sign-up and child-profile flow; needs a running Supabase stack in `.env.local` |
| `npm run test:analytics`                    | pytest for the analytics service (needs `services/analytics/.venv`)                               |
| `npm run analytics:dev`                     | Runs the analytics service on port 8000                                                           |
| `npm run clips:build`                       | Mascot clip pipeline (see above)                                                                  |
| `npm run ci`                                | Everything CI runs (same as `.github/workflows/ci.yml`)                                           |
| `npm run db:start` / `db:stop` / `db:reset` | Local Supabase stack                                                                              |

## Layout

- `src/app/` routes (`/slp/...` therapist interface, `/child/[pairCode]` child view, from milestone 3 and 5)
- `src/lib/supabase/` browser, server and proxy clients
- `src/proxy.ts` refreshes the SLP auth session (Next 16 name for middleware)
- `src/config/` configurable clinical settings (rating scale, stages, analytics thresholds)
- `src/lib/analytics/` trend method, plateau flag and ML features (F8); `services/analytics/` the ML service
- `src/lib/research/` anonymised research export and evaluation summary (F9, section 11)
- `supabase/migrations/` schema and Row Level Security; `supabase/seed.sql` placeholder sounds and items; `supabase/seed-demo.sql` local demo data
- `tests/unit/`, `tests/db/`, `e2e/` tests

## Database tests without Docker

`tests/db/` runs the real migrations and seed in [PGlite](https://pglite.dev) (Postgres in-process)
on top of `tests/db/supabase-stub.sql`, a small stand-in for Supabase's `auth` schema and roles.
That is how the RLS tests run in `npm test` and CI. The stub is not Supabase: before relying on a
change in production, also apply the migrations to a real Supabase stack (`npm run db:reset`).
