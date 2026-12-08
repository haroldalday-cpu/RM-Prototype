# PRD: AI-Assisted Articulation Therapy Tool (Prototype)

**Product:** A web app that supports speech-language pathologists (SLPs) during articulation therapy for children aged 3 to 7 with repaired cleft lip and palate (CLP).
**Status:** Prototype for an undergraduate thesis (BS Computer Engineering). Version 1.0, 2026-12-07.
**Audience:** Claude Code and the development team. Read this whole file before writing code.

---

## 1. Summary

The tool has two views that run in the browser on two separate devices during a live, therapist-guided session:

- **Therapist interface (SLP device):** set up the session, choose target sound and stage, rate each of the child's productions, add remarks, decide when the child advances, review AI outputs, approve reports.
- **Child practice view (child device):** an animated mascot models the correct articulatory placement of the target (front-face lip-sync **and** a side cutaway view of the tongue), with visual prompts and simple rewards.

The SLP's ratings feed three AI-assisted features:

1. **Mascot articulation modeling:** text-to-speech (TTS) audio plus lip-sync and tongue-view animation for every sound, syllable, word and phrase. Every clip is approved by an SLP before use.
2. **Predictive analytics:** estimates each child's progress trend per target sound and flags possible plateaus, as decision support.
3. **Session documentation:** drafts a session report (template for facts plus a language model for the summary) that the SLP edits and approves.

This is a **tool, not a game.** Do not use the word "game" in the UI, code names or docs.

---

## 2. Non-negotiable principles

These come from the thesis scope. Any feature that breaks one is out of scope, even if it seems helpful.

1. **AI assists, the SLP decides.** The system never evaluates, scores or diagnoses the child's speech.
2. **No speech capture.** Do not access the microphone. Do not record, upload or analyse the child's voice. The only judgment of a production is the SLP's rating.
3. **Every AI output passes an SLP gate.** Predictions are shown as "for SLP review". Draft reports are saved as `draft` and become `approved` only after the SLP clicks Approve. Mascot clips are unusable until `slp_approved = true`.
4. **The SLP controls progression.** Stage advancement is a manual SLP action. The system may display % correct, but never advances a child automatically.
5. **Privacy by design (Philippine Data Privacy Act of 2012, RA 10173).** Children are stored by alias code, never by real name. Only anonymised fields are sent to any external AI service. Data is encrypted in transit and at rest. Each SLP sees only their own children.
6. **English only** for the prototype.

---

## 3. Users and roles

| Role | Device | What they do |
| --- | --- | --- |
| SLP (primary user) | Laptop, tablet or phone browser | Everything except watching the mascot |
| Child (3 to 7 years) | Tablet or laptop browser, paired to a session | Watches, listens, imitates, taps to continue |
| SLP content reviewer | Same as SLP | Approves mascot clips before use (any SLP account with `can_review_content = true`) |

There is **no admin role** in the prototype. SLPs self-register with name, email, password and PRC license number. Store the license number; manual verification is out of scope.

The child view must work for pre-readers: no instructions that require reading, large touch targets (at least 64 px), audio and pictures for every prompt.

---

## 4. Scope

### In scope (prototype)

- SLP sign-up, login, logout
- Child profiles (alias code, age, repair date, notes)
- Content library: target sounds and practice items for the 4 stages
- Mascot clip pipeline (TTS, lip-sync, tongue view) with SLP approval
- Session setup and pairing a child device by code or QR
- Live session: mascot modeling on the child device, one-tap rating on the SLP device, real-time sync
- Remarks and manual stage advancement
- End of session: draft report, SLP edit, approve
- Progress dashboard per child and target sound, with trend and plateau flag
- Anonymised data export (CSV) for the thesis analysis
- Evaluation logging (see section 11)

### Out of scope

- Any speech recognition, scoring or microphone access
- Native mobile or desktop apps
- Languages other than English
- Admin console, billing, multi-clinic management
- Parent or guardian accounts
- Children with co-occurring neurodevelopmental conditions or resonance disorders needing surgical or prosthetic management (a clinical exclusion, not a software feature; show it in the child profile form as a confirmation checkbox)

---

## 5. Recommended tech stack

These are recommendations. Confirm with the team before scaffolding. If the team changes a choice, update this section.

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend + API routes | Next.js (App Router), TypeScript, Tailwind CSS | One codebase for both views, server routes for AI calls |
| Database, auth, realtime, file storage | Supabase (Postgres, Auth, Realtime, Storage, Row Level Security) | Gives real-time sync between the two devices and per-SLP access rules with little custom backend |
| Mascot rendering | SVG sprites animated in React (or Rive if the team has an artist) | Lightweight, runs in any browser |
| TTS | A cloud TTS that accepts SSML `<phoneme alphabet="ipa">` tags (e.g. Azure AI Speech) | Precise pronunciation of isolated sounds such as /p/ |
| Lip-sync | Rhubarb Lip Sync run on the TTS audio (offline, in the content pipeline). Alternative: TTS viseme events if the engine provides them | Produces a timed mouth-shape track per clip |
| Predictive analytics | Python service (FastAPI + scikit-learn), called by a Next.js route | Standard ML tooling the thesis can describe |
| Report summary | A language model API, model name set in an environment variable (e.g. Claude) | Writes the narrative summary from anonymised fields |
| Testing | Vitest (unit), Playwright (end-to-end), pytest (analytics) | |

Environment variables live in `.env.local` and are never committed. Provide `.env.example`.

---

## 6. Architecture

```
Users:            SLP (own device)                    Child (separate device)
                        |                                       ^
Presentation:   Therapist interface  --- realtime sync --->  Child practice view
                        |                                       |
Application:   SLP review & approval | Session manager | Content library
                        |
AI (support):  Predictive analytics | Session documentation | Mascot articulation model
                        |
Data (cloud):  Postgres (anonymised) | Approved reports | Storage: audio, animations, pictures
```

- Both views are routes of the same Next.js app: `/slp/...` and `/child/[sessionCode]`.
- The child device joins a session with a 6-character code or QR shown on the SLP device. It needs no login; it is bound to one live session and can only read the current prompt.
- Session state (current item, stage, "play model", "show reward") is broadcast over a Supabase Realtime channel per session. Target end-to-end delay: under 1 second.
- If the SLP device loses connection, ratings are queued in browser storage (IndexedDB) and synced when the connection returns. Show a visible "offline, will sync" badge.
- Media files are cached in the browser after first load.

---

## 7. Data model

Postgres tables. Every table with child data has Row Level Security so an SLP can read and write only rows linked to their own `slp_id`.

```
slp            (id uuid PK = auth user id, full_name, email, license_no, can_review_content bool, created_at)
child          (id uuid PK, slp_id FK, alias_code text unique, age_years int, repair_date date,
                notes text, exclusion_confirmed bool, consent_on_file bool, created_at)
target_sound   (id PK, ipa text, label text, description text)          -- e.g. /p/, "p as in pig"
content_item   (id PK, target_sound_id FK, stage int 1..4, text text,
                word_position text null  -- initial | medial | final (stage 3+)
                picture_path text null, clip_id FK null, active bool)
mascot_clip    (id PK, ssml text, audio_path text, mouth_track jsonb,     -- [{t: seconds, shape: "A".."H"|"X"}]
                tongue_view_key text,                                     -- which cutaway sprite set to show
                slp_approved bool default false, approved_by FK slp null, approved_at timestamptz null)
session        (id PK, slp_id FK, child_id FK, pair_code text, status text  -- setup | live | ended
                started_at, ended_at, remarks text)
trial          (id PK, session_id FK, content_item_id FK, stage int, rating text,
                rated_at timestamptz)
stage_progress (child_id FK, target_sound_id FK, current_stage int, advanced_at, advanced_by FK slp,
                PK(child_id, target_sound_id))
prediction     (id PK, child_id FK, target_sound_id FK, generated_at, method text  -- "trend" | "ml"
                trend_slope numeric, predicted_next numeric, plateau_flag bool,
                confidence text, seen_by_slp_at timestamptz null)
report         (id PK, session_id FK unique, draft_text text, final_text text null,
                status text  -- draft | approved
                draft_generated_at, approved_at null, edit_seconds int null)
event_log      (id PK, slp_id FK, session_id FK null, type text, payload jsonb, at timestamptz)
```

**Additions made in milestone 2** (see `supabase/migrations/`):

- `target_sound.tongue_view_key` (cutaway set copied to the sound's clips), `target_sound.is_placeholder`, `target_sound.sort_order`
- `child.archived_at` (F2 archive; children are archived, never deleted)
- `session.target_sound_id` (one target sound per session, chosen at setup)
- `content_item.sort_order`
- `clip_review (id PK, clip_id FK, reviewer_id FK slp, decision text -- approved | rejected, note text, reviewed_at)`: every approval and rejection with its note (section 11). Clips are approved only through the `review_clip()` database function.

**Additions made in milestone 4:**

- View `usable_content_item` (active items whose clip is approved). Session setup reads it; trials are checked against it.
- Storage bucket `content-pictures` (public, PNG/JPEG/WebP, 2 MB) for item pictures. Pictures show objects, never children.
- Changing an item's text unlinks its clip, so the item is pending again. SLPs cannot attach clips to items themselves.
- Seed data gives every seeded item a placeholder clip (`audio_path` starting `placeholder/`, generic mouth track) marked approved, with a `clip_review` row noting it was approved by seed data. These are replaced by the clip pipeline (milestone 8).

**Additions made in milestone 5:**

- `session.current_stage`, `session.current_item_id`, `session.planned_item_ids` so the SLP device can reload mid-session and carry on.
- Session status only moves forward (`setup` → `live` → `ended`); `started_at` and `ended_at` are stamped by the database. Ratings cannot be added to an ended session.
- Storage bucket `mascot-clips` (public, audio only) for clip audio from the pipeline (milestone 8).
- Realtime: one public Supabase broadcast channel per session, named `session:<pair code>`. The SLP device is the source of truth; the child device says `hello` on connect and receives the current state. Messages carry only media and animation data (clip audio URL, mouth track, cutaway key, picture URL): no alias code, item text or notes. Anyone who knows an open session's pair code could listen to or send on that channel; that is accepted for the prototype because no personal data is sent and ratings are written only by the signed-in SLP. Private channels would need the child device to sign in.
- The child device sends an `ack` for each state; the SLP device shows half the round trip as the sync delay, to check the 1 second target.

**Additions made in milestone 8:**

- `content_item.ipa`: optional pronunciation in IPA for the TTS phoneme tag. Stage 1 items without one use the target sound's IPA; other items without one are read as text. Seed data sets it for stages 1 and 2 (a → ɑ, ee → i, oo → u). Changing text or IPA unlinks the clip.
- `attach_new_clip()`: the clip pipeline's only write, service role only. Inserts an unapproved clip and links it to its item in one transaction; refuses placeholder audio. Clips are still approved only through `review_clip()`.
- `scripts/build-clips.mts` (`npm run clips:build`): Azure AI Speech REST (24 kHz 16-bit mono WAV), Rhubarb Lip Sync with the phonetic recogniser and the item text as dialog, audio at `mascot-clips/clips/<item id>/<clip id>.wav`. Builds for items with no clip or a rejected clip; pending clips wait for review. Voice rate is -20% (to confirm with the SLP consultant).
- Review screen `/slp/library/review` for SLPs with `can_review_content`: clips waiting for review with both mascot views, Approve or Reject (a note is required to reject), and recent decisions with notes.

**Additions made in milestone 10:**

- Offline queue (section 6): ratings go to IndexedDB (`articulation-tool` / `pending-ratings`) before the database and are retried on reconnect, every 10 seconds while waiting, and after a reload. Connection failures (no Postgres error code) keep a rating queued; database refusals drop it with an error. Resending is safe: trial ids are made on the device and a duplicate id is ignored. The trial keeps the time it was tapped: `rated_at` and the `trial_rated` event's `at` are sent by the device and clamped by triggers to between the session start and now. "Next item" works offline (the resume position is saved on reconnect); starting, advancing a stage and ending need a connection, and ending waits until no ratings are queued.
- Report export (F7): `/slp/sessions/[id]/report` shows an approved report's final text on A4 with the approving SLP's name, licence number and approval date, and a note that the summary was drafted with AI assistance. The browser's print dialog saves it as PDF. Drafts are not exported.
- Accessibility (section 9): axe-core WCAG 2.1 A/AA checks in e2e (every page; signed-in pages with the demo seed) and in component tests; a skip link on every page; the child view allows pinch zoom again (WCAG 1.4.4) and uses `touch-action: manipulation` against accidental double-tap zoom.

**Additions made in milestone 9:**

- Research page `/slp/research`: evaluation summary (prediction mean absolute error overall and by method, report edit time, % of approved reports changed and % of draft words changed, clip approvals and rejections, event log counts) and the anonymised export.
- Export: one ZIP of CSV files with a `README.txt` data dictionary: `participants`, `sessions`, `trials`, `predictions` (with the next session's actual % correct and the absolute error), `reports`, `events`, `clip_reviews`. Every ID (child, session, trial, prediction, clip, reviewer) is replaced by a random ID made fresh for each export. Alias codes, child notes and session remarks are never read; report text is read only to count changed words and is not exported; dates become days since the child's first session and times become seconds from the session start. Ages and months from repair to the first session are kept for analysis. Text cells that a spreadsheet would run as a formula are prefixed with an apostrophe.
- Tests: every table with a `child_id`, `session_id` or `slp_id` column is in the RLS isolation test; every view runs with the caller's permissions; no column other than `slp.full_name` holds a name; every section 11 event type is written by app code; the export, read through RLS, contains no alias codes, notes or database IDs, and another SLP's export is empty.

**Additions made in milestone 7:**

- `prediction.last_session_id` (the latest session the prediction used; one prediction per child, sound and latest session), `sessions_used`, `training_rows`, `fallback_reason` (why the ML method was not used). Compare `predicted_next` with the % correct of the session after `last_session_id` for the mean absolute error (section 11).
- A prediction is made when a session ends and, if missing, when the SLP opens the progress page. The trend method is linear regression of overall % correct (all stages) over session number; the plateau flag uses the same rule whichever method is used. Sessions in which every window value is at or above 90% are not flagged (ceiling). Settings are in `src/config/analytics.ts`, all to confirm with the SLP consultant.
- ML method: the Python service trains a random forest on each request from the SLP's own children (read under RLS) and keeps nothing. Features: current stage, sessions so far, sessions per week, last session % correct, and % of each rating type over the last 3 sessions. Used when the child has 5 or more sessions for the sound and there are 30 or more training rows; otherwise, or if the service fails, the trend method is used.
- `supabase/seed-demo.sql`: local-only demo account and synthetic progress data, including a plateau.

**Additions made in milestone 6:**

- A report can be drafted only for an ended session, and `draft_generated_at` is stamped by the database.
- `draft_text` holds the template part (date, alias code, sound, stages, trials, ratings and % correct per stage, stage changes from `stage_advanced` events, remarks) followed by the summary. If no language model is configured or the call fails, the summary is a bracketed note, and the report cannot be approved until the SLP replaces it.
- The language model receives only the sound, the per-stage counts and percentages, the stage changes and the remarks (with the alias code replaced by "the child", capped at 1,000 characters). It never receives the alias code, the date, child notes or the SLP's details. The model is `LLM_MODEL` (default `claude-opus-5-5`); the server-side refusal fallback is requested.
- `final_text` can be saved while the report is a draft. `edit_seconds` is the time the report page was visible while the draft was open, added up over saves.
- `event_log` payloads: `report_generated` has `report_id`, `summary` (`generated`, `not_configured` or `failed`) and the model or failure reason; `report_approved` has `report_id`, `edit_seconds` and whether the text was edited.

Rules enforced by the database, not only the app: alias codes must match `C-` plus 4 or more digits (so a name cannot be stored); age 3 to 7; both F2 checkboxes must be true; a trial can only use an active item whose clip is approved and whose sound matches the session; a report is created as `draft`, its AI draft cannot be changed, `approved_at` is set by the database, and an approved report is final; changing a clip's audio, mouth track or cutaway withdraws its approval.

**Rating scale (configurable, to be confirmed by the team's SLP consultant).** Store `rating` as a text code and define the allowed values in one config file `config/rating-scale.ts`. Default:

| Code | Label | Counts as correct |
| --- | --- | --- |
| `correct` | Correct | yes |
| `distortion` | Distortion | no |
| `compensatory` | Compensatory (e.g. glottal stop, pharyngeal fricative) | no |
| `substitution` | Substitution | no |
| `omission` | Omission | no |

**Target sounds** are also config, seeded from `supabase/seed.sql`. Seed a placeholder set of pressure consonants (/p/, /b/, /t/, /d/, /k/, /g/, /s/) and mark it "placeholder until SLP consultant confirms".

---

## 8. Features and acceptance criteria

### F1. SLP account
- Sign up with full name, email, password, license number. Log in, log out, reset password.
- **Done when:** a new SLP can register and log in; an SLP cannot see another SLP's children (verified by an RLS test).

### F2. Child profiles
- Create, edit, archive a child with alias code (auto-suggested, e.g. `C-0007`), age, repair date, notes, and two required checkboxes: "Parent/guardian consent on file" and "Child meets inclusion criteria".
- Never ask for the child's real name.
- **Done when:** a child cannot be created without both checkboxes; the child list shows alias codes only.

### F3. Content library
- Browse target sounds and their items by stage: 1 isolated sound, 2 syllables (CV and VC), 3 words (initial, medial, final position, with a picture), 4 phrases and sentences.
- Add or edit items. An item with no approved clip shows "clip pending approval" and cannot be used in a session.
- **Done when:** the seeded content shows for all 4 stages of at least one sound, and unapproved items are blocked from session setup.

### F4. Mascot clip pipeline and approval
- A script `scripts/build-clips` takes each content item, builds SSML with an IPA phoneme tag, calls TTS, saves the audio to Storage, runs Rhubarb Lip Sync on the audio to produce `mouth_track`, and assigns `tongue_view_key` from the target sound.
- Review screen for SLPs with `can_review_content`: play the clip with both mascot views, then Approve or Reject with a note.
- **Done when:** a reviewer can approve a clip, and only approved clips play in a session.

### F5. Child practice view
- Full-screen route `/child/[pairCode]`. Shows a waiting screen until the SLP starts.
- Shows the mascot front view (mouth shapes follow `mouth_track` in sync with the audio) and, beside it, the side cutaway view showing tongue placement for the target sound.
- Shows the item's picture (stage 3 and up) and plays the model when the SLP taps "Play model" or the child taps the mascot.
- Shows a short reward animation when the SLP sends "reward". No points, scores, levels or leaderboards.
- No text the child must read. No microphone permission request, ever.
- **Done when:** on a tablet, the view follows SLP actions within 1 second and the mascot's mouth matches the audio.

### F6. Live session (SLP device)
- Set up: choose child, target sound, starting stage (defaults to `stage_progress.current_stage`), item list. Show pair code and QR.
- During the session: current item, "Play model", one-tap rating buttons (from the rating scale config), "Next item", "Reward", remarks box, running count of trials and % correct for this stage.
- "Advance stage" button asks for confirmation and writes `stage_progress`. Never automatic.
- Works offline as described in section 6.
- **Done when:** an SLP can run a session of 20 trials across 2 stages with ratings saved and visible after a page reload.

### F7. Session report
- On "End session", generate a draft:
  - **Template part (no AI):** date, alias code, target sound, stages practiced, number of trials, ratings per stage, % correct, stage changes, SLP remarks.
  - **Summary part (language model):** a 3 to 5 sentence narrative. Send only the anonymised template fields. Never send the alias code, notes or any free-text field other than remarks. The prompt must tell the model not to make diagnoses or clinical recommendations.
- SLP edits the draft in a text editor, then clicks Approve. Store both `draft_text` and `final_text`, and the time spent editing.
- Export the approved report as PDF.
- **Done when:** a report cannot be marked approved without the SLP clicking Approve, and the draft is clearly labelled "AI-generated draft, review before approving".

### F8. Progress analytics
- Per child and target sound: chart % correct per session over time, by stage.
- **Trend method (works from 3 sessions):** linear regression of % correct over session number. Show slope as "improving / steady / declining".
- **Plateau flag:** no improvement above a threshold over the last N sessions. Put N and the threshold in config (defaults: N = 3, threshold = 5 percentage points) and mark them "to confirm with SLP consultant".
- **ML method (when enough data):** a model in the Python service (start with random forest regression) trained on features: current stage, sessions so far, session frequency, recent % correct per rating type. Use it only when the child has at least the configured minimum sessions and the model has enough training rows; otherwise fall back to the trend method. Record which method was used.
- Every prediction is labelled "Decision support. The SLP decides." and logs when the SLP first views it.
- **Done when:** the dashboard shows a trend after 3 sessions and a plateau flag on seeded plateau data, with the method shown.

### F9. Privacy and data handling
- RLS on every table with child data, tested.
- No real names anywhere. No microphone use anywhere (add a test that fails if `getUserMedia` appears in the codebase).
- Anonymised CSV export of trials, sessions and predictions for the thesis analysis (alias codes replaced by random IDs).
- **Done when:** the RLS test, the microphone test and the export work.

---

## 9. Non-functional requirements

- Latest Chrome, Edge, Safari and Firefox; tablet-first layout for the child view, laptop-first for the SLP view.
- Real-time sync delay under 1 second on a normal clinic connection.
- Child view loads in under 3 seconds after first visit (media cached).
- Accessibility: WCAG AA contrast on the SLP view; large touch targets on the child view.
- All secrets in environment variables; no keys in client code.

---

## 10. Build order for Claude Code

Work in this order. Finish each milestone with passing tests before starting the next. Commit after each milestone.

1. **Scaffold:** Next.js + TypeScript + Tailwind, Supabase project wiring, `.env.example`, lint, Vitest, Playwright, CI script.
2. **Data:** migrations for section 7, RLS policies, seed data (placeholder sounds and items), RLS tests.
3. **Auth and child profiles:** F1, F2.
4. **Content library:** F3, with placeholder mascot clips marked approved in seed data so later steps can run.
5. **Live session:** F6 SLP side and F5 child view with realtime pairing. Use simple placeholder mascot sprites (mouth shapes A to H and X, plus one cutaway per sound).
6. **Reports:** F7 template part first, then the language model summary, then edit and approve.
7. **Analytics:** F8 trend method and plateau flag in TypeScript first, then the Python ML service.
8. **Clip pipeline:** F4 script and approval screen.
9. **Privacy and evaluation:** F9 and section 11.
10. **Polish:** offline queue, PDF export, accessibility pass.

---

## 11. Evaluation support (for the thesis)

The thesis evaluates functionality, articulatory modeling accuracy, predictive analytics performance, documentation quality, usability and child engagement. The app must log what those need:

- `event_log` entries for session start and end, every rating, stage advance, prediction viewed, report generated, report approved.
- Report edit time (`edit_seconds`) and draft vs final text, to measure documentation time saved and how much SLPs changed the draft.
- Prediction vs actual: store each prediction's `predicted_next` so it can later be compared with the next session's actual % correct (mean absolute error).
- Clip approval and rejection notes, for modeling accuracy.

---

## 12. Open items

| Item | Owner | Default until decided |
| --- | --- | --- |
| Rating scale | SLP consultant | The 5-code scale in section 7 |
| Target sound list and stage criteria | SLP consultant | Placeholder pressure consonants |
| Plateau rule (N sessions, threshold) | SLP consultant | N = 3, 5 points |
| Mascot art and cutaway drawings | Team | Simple placeholder SVGs |
| TTS provider and voice | Team | Any engine with SSML phoneme support |
| Language model provider for summaries | Team | Set by environment variable |
| Stage advance mid-session or between sessions | SLP consultant | Allowed mid-session |
