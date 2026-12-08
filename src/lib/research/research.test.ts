import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "./csv";
import {
  buildResearchExport,
  FILES,
  pseudonymizer,
  ssmlText,
  wordsChanged,
  type RandomBytes,
  type ResearchSource,
} from "./dataset";
import { createZip } from "./zip";

// ---------------------------------------------------------------------------
// Fixtures: real-looking UUIDs and alias codes, so leaks would be caught.
// ---------------------------------------------------------------------------

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const C1 = uuid(1);
const C2 = uuid(2);
const C3 = uuid(3);
const SOUND = uuid(10);
const ITEM1 = uuid(20);
const ITEM2 = uuid(21);
const CLIP_PIPE = uuid(30);
const CLIP_SEED = uuid(31);
const S1 = uuid(41);
const S2 = uuid(42);
const S3 = uuid(43);
const S4 = uuid(44);
const S5 = uuid(45);
const F1 = uuid(51);
const F2 = uuid(52);
const F3 = uuid(53);
const R1 = uuid(61);
const R2 = uuid(62);
const REVIEWER = uuid(70);

let trialN = 100;
function trials(session: string, start: string, ratings: string[], stage = 1) {
  return ratings.map((rating, i) => ({
    id: uuid(trialN++),
    session_id: session,
    content_item_id: stage === 1 ? ITEM1 : ITEM2,
    stage,
    rating: rating as "correct",
    rated_at: new Date(Date.parse(start) + (i + 1) * 30_000).toISOString(),
  }));
}

const session = (id: string, child: string, start: string, status: "ended" | "live" = "ended") => ({
  id,
  child_id: child,
  target_sound_id: SOUND,
  status,
  started_at: start,
  ended_at: status === "ended" ? new Date(Date.parse(start) + 30 * 60_000).toISOString() : null,
  created_at: start,
});

const prediction = (id: string, last: string | null, method: "trend" | "ml", next: string) => ({
  id,
  child_id: C1,
  target_sound_id: SOUND,
  generated_at: "2026-11-10T02:00:00.000Z",
  method,
  trend_slope: "12.5",
  predicted_next: next,
  plateau_flag: false,
  confidence: "low",
  seen_by_slp_at: id === F1 ? "2026-11-10T02:06:00.000Z" : null,
  last_session_id: last,
  sessions_used: 2,
  training_rows: method === "ml" ? 40 : null,
  fallback_reason: method === "ml" ? null : "child_has_too_few_sessions",
});

const s1Trials = trials(S1, "2026-11-02T01:00:00.000Z", [
  "correct",
  "distortion",
  "correct",
  "omission",
]);

function source(): ResearchSource {
  return {
    children: [
      { id: C1, age_years: 5, repair_date: "2024-03-15" },
      { id: C2, age_years: 4, repair_date: null },
      { id: C3, age_years: 6, repair_date: "2023-01-01" },
    ],
    sounds: [{ id: SOUND, ipa: "p" }],
    items: [
      {
        id: ITEM1,
        target_sound_id: SOUND,
        stage: 1,
        text: "p",
        word_position: null,
        clip_id: CLIP_PIPE,
      },
      {
        id: ITEM2,
        target_sound_id: SOUND,
        stage: 2,
        text: "pa",
        word_position: null,
        clip_id: null,
      },
    ],
    sessions: [
      session(S1, C1, "2026-11-02T01:00:00.000Z"),
      session(S2, C1, "2026-11-05T01:00:00.000Z"),
      session(S3, C1, "2026-11-09T01:00:00.000Z"),
      session(S4, C1, "2026-11-12T01:00:00.000Z", "live"),
      session(S5, C2, "2026-11-03T01:00:00.000Z"),
    ],
    trials: [
      ...s1Trials,
      ...trials(S2, "2026-11-05T01:00:00.000Z", ["correct", "correct", "correct", "omission"]),
      ...trials(S3, "2026-11-09T01:00:00.000Z", ["correct", "correct"], 2),
      ...trials(S5, "2026-11-03T01:00:00.000Z", ["omission"]),
    ],
    predictions: [
      prediction(F1, S2, "trend", "80"), // actual next (S3) 100: error 20
      prediction(F2, S1, "ml", "60"), // actual next (S2) 75: error 15
      prediction(F3, S3, "trend", "90"), // no next session yet
    ],
    reports: [
      {
        id: R1,
        session_id: S1,
        draft_text: "Session report for C-0001. The child practised p. Good work today.",
        final_text: "Session report for C-0001. The child practised p. Very good work today.",
        status: "approved",
        draft_generated_at: "2026-11-02T01:31:00.000Z",
        approved_at: "2026-11-02T01:41:00.000Z",
        edit_seconds: 120,
      },
      {
        id: R2,
        session_id: S2,
        draft_text: "Session report for C-0001.",
        final_text: null,
        status: "draft",
        draft_generated_at: "2026-11-05T01:31:00.000Z",
        approved_at: null,
        edit_seconds: null,
      },
    ],
    events: [
      {
        id: 1,
        session_id: S1,
        type: "session_started",
        payload: { target_sound_id: SOUND },
        at: "2026-11-02T01:00:00.000Z",
      },
      {
        id: 2,
        session_id: S1,
        type: "trial_rated",
        payload: { trial_id: s1Trials[0].id, content_item_id: ITEM1, stage: 1, rating: "correct" },
        at: "2026-11-02T01:00:30.000Z",
      },
      {
        id: 3,
        session_id: S1,
        type: "stage_advanced",
        payload: { from: 1, to: 2, target_sound_id: SOUND },
        at: "2026-11-02T01:10:00.000Z",
      },
      {
        id: 4,
        session_id: null,
        type: "prediction_viewed",
        payload: { prediction_id: F1, method: "trend", plateau_flag: false },
        at: "2026-11-10T02:06:00.000Z",
      },
      {
        id: 5,
        session_id: S1,
        type: "report_generated",
        payload: { report_id: R1, summary: "generated", model: "x" },
        at: "2026-11-02T01:31:00.000Z",
      },
      {
        id: 6,
        session_id: S1,
        type: "report_approved",
        payload: { report_id: R1, edit_seconds: 120, edited: true },
        at: "2026-11-02T01:41:00.000Z",
      },
      {
        id: 7,
        session_id: S1,
        type: "trial_rated",
        payload: { trial_id: uuid(999), stage: 1, rating: "correct" }, // undone rating
        at: "2026-11-02T01:11:00.000Z",
      },
    ],
    clips: [
      {
        id: CLIP_PIPE,
        ssml: '<speak><voice name="v"><phoneme alphabet="ipa" ph="p">p</phoneme></voice></speak>',
        audio_path: `clips/${ITEM1}/${CLIP_PIPE}.wav`,
        tongue_view_key: "bilabial",
      },
      {
        id: CLIP_SEED,
        ssml: "<speak>pa &amp; pa</speak>",
        audio_path: "placeholder/pa",
        tongue_view_key: "bilabial",
      },
    ],
    clipReviews: [
      {
        id: uuid(80),
        clip_id: CLIP_SEED,
        reviewer_id: null,
        decision: "approved",
        note: "Approved by seed data",
        reviewed_at: "2026-11-01T00:00:00.000Z",
      },
      {
        id: uuid(81),
        clip_id: CLIP_PIPE,
        reviewer_id: REVIEWER,
        decision: "rejected",
        note: "-too fast, lips close late",
        reviewed_at: "2026-11-01T01:00:00.000Z",
      },
      {
        id: uuid(82),
        clip_id: CLIP_PIPE,
        reviewer_id: REVIEWER,
        decision: "approved",
        note: null,
        reviewed_at: "2026-11-01T02:00:00.000Z",
      },
    ],
  };
}

/** Deterministic bytes, so test runs are repeatable. */
function counterRandom(): RandomBytes {
  let n = 0;
  return (size) => Uint8Array.from({ length: size }, () => (n++ * 37 + 11) & 0xff);
}

// ---------------------------------------------------------------------------
// A small CSV reader for the assertions (handles quoted cells).
// ---------------------------------------------------------------------------

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") continue;
    else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

function exportOf(src = source()) {
  const out = buildResearchExport(src, {
    random: counterRandom(),
    exportedAt: new Date("2026-12-08T03:00:00.000Z"),
  });
  const file = (name: string) => out.files.find((f) => f.name === name)!.content;
  const table = (name: keyof typeof FILES) => parseCsv(file(name));
  return { ...out, file, table };
}

// ---------------------------------------------------------------------------

describe("csv", () => {
  it("quotes cells with commas, quotes or line breaks", () => {
    expect(csvCell('say "pa", then ba')).toBe('"say ""pa"", then ba"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(true)).toBe("true");
  });

  it("stops spreadsheets from running text as a formula, but keeps negative numbers", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-too fast")).toBe("'-too fast");
    expect(csvCell("@x")).toBe("'@x");
    expect(csvCell(-2.5)).toBe("-2.5");
  });

  it("writes a header, CRLF rows and a byte order mark", () => {
    expect(toCsv(["a", "b"], [{ a: 1, b: "x" }])).toBe("\uFEFFa,b\r\n1,x\r\n");
  });
});

describe("zip", () => {
  /** Reads a stored ZIP through its central directory. */
  function readZip(bytes: Uint8Array) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = bytes.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    const count = v.getUint16(end + 10, true);
    let at = v.getUint32(end + 16, true);
    const out: { name: string; text: string; crcOk: boolean }[] = [];
    for (let i = 0; i < count; i++) {
      expect(v.getUint32(at, true)).toBe(0x02014b50);
      const crc = v.getUint32(at + 16, true);
      const size = v.getUint32(at + 20, true);
      const nameLen = v.getUint16(at + 28, true);
      const offset = v.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
      expect(v.getUint32(offset, true)).toBe(0x04034b50);
      const dataAt = offset + 30 + v.getUint16(offset + 26, true);
      const data = bytes.subarray(dataAt, dataAt + size);
      out.push({ name, text: new TextDecoder().decode(data), crcOk: crc32(data) === crc });
      at += 46 + nameLen;
    }
    return out;
  }

  it("round-trips files, including non-ASCII text", () => {
    const zip = createZip([
      { name: "a.csv", content: "ipa\r\nɡ\r\n" },
      { name: "README.txt", content: "hello" },
    ]);
    expect(readZip(zip)).toEqual([
      { name: "a.csv", text: "ipa\r\nɡ\r\n", crcOk: true },
      { name: "README.txt", text: "hello", crcOk: true },
    ]);
  });
});

describe("helpers", () => {
  it("counts changed words", () => {
    expect(wordsChanged("good work today", "very good work today")).toBe(1);
    expect(wordsChanged("a b c", "a x c")).toBe(1);
    expect(wordsChanged("a b", "")).toBe(2);
    expect(wordsChanged("same  text", "same text")).toBe(0);
  });

  it("reads the spoken words from SSML", () => {
    expect(ssmlText('<speak><phoneme ph="ɑ">a &amp; b</phoneme></speak>')).toBe("a & b");
  });

  it("gives each id one random ID and never reuses one", () => {
    const next = pseudonymizer("P", () => Uint8Array.from([1, 2, 3, 4]));
    expect(next("x")).toBe("P-01020304");
    expect(next("x")).toBe("P-01020304");
    expect(next(null)).toBeNull();
    let n = 0;
    const clash = pseudonymizer("P", () => Uint8Array.from([0, 0, 0, n++ < 2 ? 0 : 1]));
    expect(clash("a")).toBe("P-00000000");
    expect(clash("b")).toBe("P-00000001");
  });
});

describe("research export (F9, section 11)", () => {
  it("has a README and the seven CSV files", () => {
    expect(exportOf().files.map((f) => f.name)).toEqual([
      "README.txt",
      "participants.csv",
      "sessions.csv",
      "trials.csv",
      "predictions.csv",
      "reports.csv",
      "events.csv",
      "clip_reviews.csv",
    ]);
  });

  it("contains no database ids, alias codes, report text or calendar dates", () => {
    const { files } = exportOf();
    const all = files.map((f) => f.content).join("\n");
    expect(all).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(all).not.toMatch(/C-\d{4}/);
    expect(all).not.toContain("Good work today");
    const csvs = files.filter((f) => f.name.endsWith(".csv")).map((f) => f.content);
    expect(csvs.join("\n")).not.toMatch(/20\d\d-\d\d-\d\d/);
  });

  it("uses the same random IDs across files", () => {
    const { table } = exportOf();
    const participants = table("participants.csv");
    const sessions = table("sessions.csv");
    const trials = table("trials.csv");
    const ids = new Set(participants.map((p) => p.participant_id));
    expect(ids.size).toBe(3);
    for (const s of sessions) expect(ids.has(s.participant_id)).toBe(true);
    const sessionIds = new Set(sessions.map((s) => s.session_id));
    for (const t of trials) expect(sessionIds.has(t.session_id)).toBe(true);
    for (const id of ids) expect(id).toMatch(/^P-[0-9a-f]{8}$/);
  });

  it("makes new IDs for every export", () => {
    const a = buildResearchExport(source()).files[1].content;
    const b = buildResearchExport(source()).files[1].content;
    expect(a).not.toBe(b);
  });

  it("describes children without identifying dates", () => {
    const { table } = exportOf();
    const rows = table("participants.csv");
    const c1 = rows.find((r) => r.age_years === "5")!;
    // Repair 2024-03-15, first session 2026-11-02: 31 whole months.
    expect(c1).toMatchObject({ months_repair_to_first_session: "31", sessions_ended: "3" });
    expect(rows.find((r) => r.age_years === "4")!.months_repair_to_first_session).toBe("");
    expect(rows.find((r) => r.age_years === "6")!.sessions_ended).toBe("0");
  });

  it("numbers sessions and days like the progress chart", () => {
    const { table } = exportOf();
    const p1 = table("participants.csv").find((r) => r.age_years === "5")!.participant_id;
    const rows = table("sessions.csv").filter((s) => s.participant_id === p1);
    expect(
      rows.map((s) => [s.session_number, s.day, s.status, s.percent_correct, s.stages]),
    ).toEqual([
      ["1", "0", "ended", "50", "1"],
      ["2", "3", "ended", "75", "1"],
      ["3", "7", "ended", "100", "2"],
      ["", "10", "live", "", ""],
    ]);
    expect(rows[0]).toMatchObject({
      duration_minutes: "30",
      trials: "4",
      correct: "2",
      n_correct: "2",
      n_distortion: "1",
      n_omission: "1",
    });
  });

  it("lists trials in order with time from the session start", () => {
    const { table } = exportOf();
    const first = table("trials.csv").filter((t) => t.trial_number === "1")[0];
    expect(first).toMatchObject({
      target_sound: "p",
      stage: "1",
      item_text: "p",
      rating: "correct",
      counts_as_correct: "true",
      seconds_from_session_start: "30",
    });
  });

  it("compares each prediction with the next session's actual result", () => {
    const { table, summary } = exportOf();
    const rows = table("predictions.csv");
    const sessions = table("sessions.csv");
    const byNumber = (n: string) => sessions.find((s) => s.session_number === n && s.day !== "")!;
    const f1 = rows.find((r) => r.predicted_next === "80")!;
    expect(f1).toMatchObject({
      method: "trend",
      based_on_session_id: byNumber("2").session_id,
      next_session_id: byNumber("3").session_id,
      actual_next: "100",
      abs_error: "20",
      seen_by_slp: "true",
      minutes_to_first_view: "6",
      trend_slope: "12.5",
    });
    expect(rows.find((r) => r.predicted_next === "60")).toMatchObject({
      method: "ml",
      actual_next: "75",
      abs_error: "15",
    });
    expect(rows.find((r) => r.predicted_next === "90")).toMatchObject({
      next_session_id: "",
      actual_next: "",
      abs_error: "",
      seen_by_slp: "false",
    });
    expect(summary.predictions).toEqual({
      total: 3,
      withActual: 2,
      mae: 17.5,
      byMethod: [
        { method: "trend", predictions: 1, mae: 20 },
        { method: "ml", predictions: 1, mae: 15 },
      ],
    });
  });

  it("measures report edits without exporting the text", () => {
    const { table, summary } = exportOf();
    const [approved, draft] = table("reports.csv");
    expect(approved).toMatchObject({
      status: "approved",
      summary_source: "generated",
      edit_seconds: "120",
      draft_words: "11",
      final_words: "12",
      words_changed: "2", // "Good" -> "Very good" (case counts)
      percent_changed: "18.2",
      edited: "true",
      minutes_draft_to_approval: "10",
    });
    expect(draft).toMatchObject({ status: "draft", final_words: "", edited: "" });
    expect(summary.reports).toEqual({
      drafted: 2,
      approved: 1,
      meanEditSeconds: 120,
      medianEditSeconds: 120,
      percentEdited: 100,
      meanPercentChanged: 18.2,
      summarySources: { generated: 1, unknown: 1 },
    });
  });

  it("exports the event log with only whitelisted details", () => {
    const { table, summary } = exportOf();
    const rows = table("events.csv");
    const trials = table("trials.csv");
    expect(rows.map((r) => r.event_type)).toEqual([
      "session_started",
      "trial_rated",
      "stage_advanced",
      "trial_rated",
      "report_generated",
      "report_approved",
      "prediction_viewed",
    ]);
    const [, rated, advanced, undone, generated, approvedEv, viewed] = rows;
    expect(trials.some((t) => t.trial_id === rated.trial_id)).toBe(true);
    expect(rated).toMatchObject({
      stage: "1",
      rating: "correct",
      seconds_from_session_start: "30",
    });
    expect(undone.trial_id).toBe("");
    expect(advanced).toMatchObject({ from_stage: "1", to_stage: "2", day: "0" });
    expect(generated.summary_source).toBe("generated");
    expect(approvedEv).toMatchObject({ edit_seconds: "120", edited: "true" });
    const predictions = table("predictions.csv");
    expect(viewed).toMatchObject({
      prediction_id: predictions.find((p) => p.predicted_next === "80")!.prediction_id,
      session_id: "",
      day: "8",
    });
    expect(viewed.participant_id).toMatch(/^P-/);
    expect(summary.events.trial_rated).toBe(2);
  });

  it("exports clip review notes and counts only pipeline clips", () => {
    const { table, file, summary } = exportOf();
    const rows = table("clip_reviews.csv");
    expect(rows.map((r) => [r.clip_source, r.decision, r.reviewer_id === ""])).toEqual([
      ["placeholder", "approved", true],
      ["pipeline", "rejected", false],
      ["pipeline", "approved", false],
    ]);
    expect(rows[1]).toMatchObject({
      target_sound: "p",
      stage: "1",
      spoken_text: "p",
      note: "'-too fast, lips close late",
    });
    expect(rows[1].reviewer_id).toBe(rows[2].reviewer_id);
    expect(rows[0].spoken_text).toBe("pa & pa");
    expect(file("clip_reviews.csv")).toContain('"\'-too fast, lips close late"');
    expect(summary.clips).toEqual({ approved: 1, rejected: 1, rejectedWithNote: 1 });
  });

  it("documents every column in the README", () => {
    const { file } = exportOf();
    const readme = file("README.txt");
    for (const [name, def] of Object.entries(FILES)) {
      expect(readme).toContain(name);
      for (const col of Object.keys(def.columns)) expect(readme).toContain(`  ${col}: `);
      const header = file(name)
        .replace(/^\uFEFF/, "")
        .split("\r\n")[0];
      expect(header).toBe(Object.keys(def.columns).join(","));
    }
    expect(readme).toContain("Exported on 2026-12-08");
    expect(readme).toContain("17.5 points over 2 predictions");
  });
});
