import { describe, expect, it } from "vitest";
import { normaliseTrack, shapeAt, trackDuration } from "../mascot/lipsync";
import { parseSessionSetup } from "../validation/session";
import { buildPrompt, type SessionItem } from "./prompt";
import {
  childReducer,
  initialChildState,
  isLiveMessage,
  nextSeq,
  normalisePairCode,
  PAIR_CODE_RE,
  type Prompt,
} from "./protocol";
import { itemsForStage, nextItemId, stageStats, statsByStage } from "./session-logic";

const prompt = (itemId = "i1"): Prompt => ({
  itemId,
  stage: 1,
  pictureUrl: null,
  clip: { audioUrl: null, mouthTrack: [], tongueViewKey: "bilabial-stop" },
});

describe("childReducer", () => {
  it("applies newer state and ignores stale or repeated state", () => {
    const s1 = childReducer(initialChildState, {
      type: "state",
      seq: 10,
      status: "live",
      prompt: prompt(),
    });
    expect(s1).toMatchObject({ status: "live", lastSeq: 10, prompt: { itemId: "i1" } });
    const stale = childReducer(s1, { type: "state", seq: 9, status: "setup", prompt: null });
    expect(stale).toBe(s1);
    expect(childReducer(s1, { type: "state", seq: 10, status: "ended", prompt: null })).toBe(s1);
  });

  it("plays only for the current item while live", () => {
    const setup = childReducer(initialChildState, {
      type: "state",
      seq: 1,
      status: "setup",
      prompt: prompt(),
    });
    expect(childReducer(setup, { type: "play", seq: 2, itemId: "i1" }).playCount).toBe(0);

    const live = childReducer(setup, { type: "state", seq: 3, status: "live", prompt: prompt() });
    expect(childReducer(live, { type: "play", seq: 4, itemId: "other" }).playCount).toBe(0);
    expect(childReducer(live, { type: "play", seq: 4, itemId: "i1" }).playCount).toBe(1);
  });

  it("shows rewards only while live", () => {
    expect(childReducer(initialChildState, { type: "reward", seq: 1 }).rewardCount).toBe(0);
    const live = childReducer(initialChildState, {
      type: "state",
      seq: 1,
      status: "live",
      prompt: prompt(),
    });
    expect(childReducer(live, { type: "reward", seq: 2 }).rewardCount).toBe(1);
  });
});

describe("protocol helpers", () => {
  it("validates messages from the channel", () => {
    expect(isLiveMessage({ type: "hello" })).toBe(true);
    expect(isLiveMessage({ type: "ack", seq: 3 })).toBe(true);
    expect(isLiveMessage({ type: "state", seq: 1, status: "live", prompt: null })).toBe(true);
    expect(isLiveMessage({ type: "state", seq: 1, status: "hacked", prompt: null })).toBe(false);
    expect(isLiveMessage({ type: "play", seq: 1 })).toBe(false);
    expect(isLiveMessage("hello")).toBe(false);
    expect(isLiveMessage(null)).toBe(false);
  });

  it("keeps sequence numbers increasing", () => {
    expect(nextSeq(0, 1000)).toBe(1000);
    expect(nextSeq(1000, 1000)).toBe(1001);
    expect(nextSeq(5000, 1000)).toBe(5001);
  });

  it("normalises typed pair codes", () => {
    expect(normalisePairCode(" k7m-p2q ")).toBe("K7MP2Q");
    expect(PAIR_CODE_RE.test("K7MP2Q")).toBe(true);
    expect(PAIR_CODE_RE.test("K7MP2O")).toBe(false); // no O
    expect(PAIR_CODE_RE.test("K7MP2")).toBe(false);
  });
});

describe("lip-sync", () => {
  const track = normaliseTrack([
    { t: 0.3, shape: "C" },
    { t: 0, shape: "X" },
    { t: 0.1, shape: "A" },
    { t: "bad", shape: "B" },
    { t: 0.2, shape: "Q" },
  ]);

  it("drops invalid cues and sorts by time", () => {
    expect(track).toEqual([
      { t: 0, shape: "X" },
      { t: 0.1, shape: "A" },
      { t: 0.3, shape: "C" },
    ]);
    expect(normaliseTrack("nope")).toEqual([]);
  });

  it("returns the shape of the last cue at or before t", () => {
    expect(shapeAt(track, 0.05)).toBe("X");
    expect(shapeAt(track, 0.1)).toBe("A");
    expect(shapeAt(track, 0.29)).toBe("A");
    expect(shapeAt(track, 5)).toBe("C");
    expect(shapeAt([], 1)).toBe("X");
  });

  it("estimates the duration of a track", () => {
    expect(trackDuration(track)).toBeCloseTo(0.55);
    expect(trackDuration([])).toBe(0);
  });
});

describe("session logic", () => {
  const trials = [
    { stage: 1, rating: "correct" as const },
    { stage: 1, rating: "distortion" as const },
    { stage: 1, rating: "correct" as const },
    { stage: 2, rating: "omission" as const },
  ];

  it("computes trials and % correct per stage", () => {
    expect(stageStats(trials, 1)).toEqual({ trials: 3, correct: 2, percentCorrect: 67 });
    expect(stageStats(trials, 3)).toEqual({ trials: 0, correct: 0, percentCorrect: null });
    expect(statsByStage(trials).map((s) => [s.stage, s.percentCorrect])).toEqual([
      [1, 67],
      [2, 0],
    ]);
  });

  const items = [
    { id: "a", stage: 1 },
    { id: "b", stage: 2 },
    { id: "c", stage: 2 },
    { id: "d", stage: 2 },
  ];

  it("uses planned items at a stage, or all usable ones when none were planned", () => {
    expect(itemsForStage(items, ["b", "d"], 2).map((i) => i.id)).toEqual(["b", "d"]);
    expect(itemsForStage(items, ["a"], 2).map((i) => i.id)).toEqual(["b", "c", "d"]);
  });

  it("moves to the next item and wraps round", () => {
    const at2 = itemsForStage(items, [], 2);
    expect(nextItemId(at2, "b")).toBe("c");
    expect(nextItemId(at2, "d")).toBe("b");
    expect(nextItemId(at2, null)).toBe("b");
    expect(nextItemId([], "b")).toBeNull();
  });
});

describe("buildPrompt", () => {
  const item: SessionItem = {
    id: "item-1",
    stage: 3,
    text: "pig",
    word_position: "initial",
    picture_path: "items/1/pig.png",
    clip: {
      audio_path: "clips/pig.mp3",
      mouth_track: [{ t: 0, shape: "A" }],
      tongue_view_key: "bilabial-stop",
    },
  };

  it("sends media and animation only, never the item text", () => {
    const p = buildPrompt(item, "https://x.supabase.co");
    expect(p).toEqual({
      itemId: "item-1",
      stage: 3,
      pictureUrl: "https://x.supabase.co/storage/v1/object/public/content-pictures/items/1/pig.png",
      clip: {
        audioUrl: "https://x.supabase.co/storage/v1/object/public/mascot-clips/clips/pig.mp3",
        mouthTrack: [{ t: 0, shape: "A" }],
        tongueViewKey: "bilabial-stop",
      },
    });
    expect(JSON.stringify(p)).not.toContain('pig"');
  });

  it("has no audio for placeholder clips and no picture below stage 3", () => {
    const p = buildPrompt(
      { ...item, stage: 2, clip: { ...item.clip, audio_path: "placeholder/x.mp3" } },
      "https://x.supabase.co",
    );
    expect(p.clip.audioUrl).toBeNull();
    expect(p.pictureUrl).toBeNull();
  });
});

describe("parseSessionSetup", () => {
  const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const form = (entries: [string, string][]) => {
    const fd = new FormData();
    for (const [k, v] of entries) fd.append(k, v);
    return fd;
  };

  it("accepts child, sound, stage and items", () => {
    const r = parseSessionSetup(
      form([
        ["childId", uuid(1)],
        ["soundId", uuid(2)],
        ["stage", "2"],
        ["itemIds", uuid(3)],
        ["itemIds", uuid(4)],
        ["itemIds", uuid(3)],
      ]),
    );
    expect(r).toEqual({
      ok: true,
      data: { childId: uuid(1), soundId: uuid(2), stage: 2, itemIds: [uuid(3), uuid(4)] },
    });
  });

  it("needs at least one item and valid ids", () => {
    const r = parseSessionSetup(
      form([
        ["childId", "x"],
        ["stage", "9"],
      ]),
    );
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual(["childId", "itemIds", "soundId", "stage"]);
  });
});
