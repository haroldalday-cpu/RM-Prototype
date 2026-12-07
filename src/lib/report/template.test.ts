import { describe, expect, it } from "vitest";
import type { RatingCode } from "@/config/rating-scale";
import {
  DRAFT_LABEL,
  SUMMARY_MISSING,
  SUMMARY_SYSTEM_PROMPT,
  buildFacts,
  composeDraft,
  countSentences,
  dateInManila,
  renderTemplate,
  stageChangesFromEvents,
  summaryInput,
  summaryPrompt,
} from "./template";

const t = (stage: number, rating: RatingCode) => ({ stage, rating });

const facts = buildFacts({
  // 23:30 UTC on 6 Dec is 7 Dec in Manila.
  sessionDate: "2026-12-06T23:30:00Z",
  aliasCode: "C-0042",
  sound: { ipa: "s", label: "s as in sun" },
  trials: [
    t(1, "correct"),
    t(1, "correct"),
    t(1, "correct"),
    t(1, "distortion"),
    t(2, "correct"),
    t(2, "compensatory"),
  ],
  stageChanges: [{ from: 1, to: 2 }],
  remarks: "  C-0042 was tired today; c-0042 asked for breaks.  ",
});

describe("buildFacts", () => {
  it("counts trials, ratings and % correct per stage and overall", () => {
    expect(facts.date).toBe("2026-12-07");
    expect(facts.totalTrials).toBe(6);
    expect(facts.totalCorrect).toBe(4);
    expect(facts.percentCorrect).toBe(67);
    expect(facts.stages.map((s) => [s.stage, s.trials, s.correct, s.percentCorrect])).toEqual([
      [1, 4, 3, 75],
      [2, 2, 1, 50],
    ]);
    expect(facts.stages[0].ratings).toMatchObject({ correct: 3, distortion: 1, omission: 0 });
    expect(facts.remarks).toBe("C-0042 was tired today; c-0042 asked for breaks.");
  });

  it("handles a session with no trials and no remarks", () => {
    const empty = buildFacts({
      sessionDate: "2026-12-07T02:00:00Z",
      aliasCode: "C-0001",
      sound: { ipa: "p", label: "p" },
      trials: [],
      stageChanges: [],
      remarks: "   ",
    });
    expect(empty.percentCorrect).toBeNull();
    expect(empty.remarks).toBeNull();
    expect(renderTemplate(empty)).toContain("No trials were rated.");
  });
});

describe("renderTemplate (no AI)", () => {
  it("lists every template field from the PRD", () => {
    const text = renderTemplate(facts);
    for (const line of [
      "Date: 2026-12-07",
      "Child: C-0042",
      "Target sound: /s/ (s as in sun)",
      "Stages practised: 1. Isolated sound; 2. Syllables (CV and VC)",
      "Trials: 6",
      "Overall: 4 of 6 correct (67%)",
      "Stage 1, Isolated sound: 4 trials, 3 correct (75%)",
      "Correct 3, Distortion 1",
      "Correct 1, Compensatory 1",
      "Stage changes: advanced from stage 1 to stage 2 by the SLP",
      "SLP remarks: C-0042 was tired today",
    ]) {
      expect(text).toContain(line);
    }
  });
});

describe("summaryInput (sent to the language model)", () => {
  const input = summaryInput(facts);
  const sent = JSON.stringify(input) + summaryPrompt(input) + SUMMARY_SYSTEM_PROMPT;

  it("never contains the alias code or the date", () => {
    expect(sent).not.toMatch(/C-0042/i);
    expect(sent).not.toContain("2026-12-07");
    expect(Object.keys(input)).not.toContain("aliasCode");
    expect(Object.keys(input)).not.toContain("date");
    expect(input.remarks).toBe("the child was tired today; the child asked for breaks.");
  });

  it("does not change the facts it was built from", () => {
    expect(facts.remarks).toContain("C-0042");
  });

  it("keeps the session numbers", () => {
    const prompt = summaryPrompt(input);
    expect(prompt).toContain("Total trials: 6; correct: 4 (67%)");
    expect(prompt).toContain("Stage 2, Syllables (CV and VC): 2 trials, 1 correct (50%)");
    expect(prompt).toContain("advanced from stage 1 to stage 2");
  });

  it("caps long remarks", () => {
    const long = summaryInput({ ...facts, remarks: "a".repeat(5000) });
    expect(long.remarks).toHaveLength(1000);
  });
});

describe("SUMMARY_SYSTEM_PROMPT", () => {
  it("forbids diagnoses and clinical recommendations and asks for 3 to 5 sentences", () => {
    expect(SUMMARY_SYSTEM_PROMPT).toMatch(/Do not make diagnoses/);
    expect(SUMMARY_SYSTEM_PROMPT).toMatch(/Do not make clinical recommendations/);
    expect(SUMMARY_SYSTEM_PROMPT).toMatch(/3 to 5 sentences/);
  });
});

describe("composeDraft", () => {
  it("puts the summary after the template part", () => {
    const d = composeDraft(facts, "The child practised /s/.");
    expect(d.indexOf("SESSION REPORT")).toBeLessThan(d.indexOf("Summary\nThe child practised"));
  });

  it("leaves a note for the SLP when there is no summary", () => {
    expect(composeDraft(facts, null)).toContain(SUMMARY_MISSING);
    expect(composeDraft(facts, "  ")).toContain(SUMMARY_MISSING);
  });

  it("has the required draft label text", () => {
    expect(DRAFT_LABEL).toBe("AI-generated draft, review before approving");
  });
});

describe("helpers", () => {
  it("reads stage changes from event payloads and skips bad ones", () => {
    expect(
      stageChangesFromEvents([{ from: 1, to: 2 }, null, { from: "1" }, { from: 2, to: 3 }]),
    ).toEqual([
      { from: 1, to: 2 },
      { from: 2, to: 3 },
    ]);
  });

  it("counts sentences", () => {
    expect(countSentences("One. Two! Three? ")).toBe(3);
    expect(countSentences("")).toBe(0);
  });

  it("formats dates in Manila time", () => {
    expect(dateInManila("2026-12-07T16:30:00Z")).toBe("2026-12-08");
  });
});
