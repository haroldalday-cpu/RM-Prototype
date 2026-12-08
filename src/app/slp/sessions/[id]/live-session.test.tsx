import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelStatus, OpenChannel } from "@/lib/live/channel";
import type { SessionItem } from "@/lib/live/prompt";
import type { LiveMessage } from "@/lib/live/protocol";
import { memoryRatingStore, OfflineError } from "@/lib/live/rating-queue";
import type { SessionApi } from "@/lib/live/session-api";
import { LiveSession, type LiveSessionProps } from "./live-session";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
// The real Server Action is a network call; the tests pass draftReport instead.
vi.mock("./report-actions", () => ({ generateReport: vi.fn() }));
vi.mock("../../children/[id]/progress/actions", () => ({ refreshPredictionForSession: vi.fn() }));
vi.mock("qrcode", () => ({ default: { toString: vi.fn().mockResolvedValue("<svg></svg>") } }));

const item = (id: string, stage: number, text: string): SessionItem => ({
  id,
  stage,
  text,
  word_position: null,
  picture_path: null,
  clip: { audio_path: "placeholder/x.mp3", mouth_track: [], tongue_view_key: "bilabial-stop" },
});

const ITEMS = [item("s1a", 1, "p"), item("s2a", 2, "pa"), item("s2b", 2, "pee")];

function fakeApi(): SessionApi & { calls: Record<string, unknown[][]> } {
  const calls: Record<string, unknown[][]> = {};
  const rec =
    (name: string) =>
    async (...args: unknown[]) => {
      (calls[name] ??= []).push(args);
    };
  return {
    calls,
    start: rec("start"),
    setCurrent: rec("setCurrent"),
    rate: rec("rate"),
    advanceStage: rec("advanceStage"),
    saveRemarks: rec("saveRemarks"),
    end: rec("end"),
  };
}

function fakeChannel() {
  const sent: LiveMessage[] = [];
  let deliver: (m: LiveMessage) => void = () => undefined;
  let setStatus: (s: ChannelStatus) => void = () => undefined;
  const open: OpenChannel = (_c, onMessage, onStatus) => {
    deliver = onMessage;
    setStatus = onStatus;
    return { send: (m) => sent.push(m), close: () => undefined };
  };
  return {
    open,
    sent,
    receive: (m: LiveMessage) => act(() => deliver(m)),
    connect: () => act(() => setStatus("connected")),
  };
}

function setup(overrides: Partial<LiveSessionProps> = {}) {
  const api = fakeApi();
  const ch = fakeChannel();
  render(
    <LiveSession
      session={{
        id: "sess",
        pairCode: "K7MP2Q",
        status: "setup",
        currentStage: 1,
        currentItemId: "s1a",
        remarks: "",
        plannedItemIds: ["s1a"],
      }}
      childId="child"
      childAlias="C-0007"
      sound={{ id: "snd", ipa: "p", label: "p as in pig" }}
      slpId="slp"
      items={ITEMS}
      trials={[]}
      api={api}
      openChannel={ch.open}
      {...overrides}
    />,
  );
  return { api, ch };
}

const lastState = (sent: LiveMessage[]) => [...sent].reverse().find((m) => m.type === "state");

beforeEach(() => vi.clearAllMocks());

describe("LiveSession (F6)", () => {
  it("shows the pair code, and keeps rating disabled until the session starts", () => {
    setup();
    expect(screen.getByTestId("pair-code")).toHaveTextContent("K7MP2Q");
    expect(screen.getByRole("button", { name: "Correct" })).toBeDisabled();
    expect(screen.getByTestId("current-item")).toHaveTextContent("p");
  });

  it("starting sends the current prompt to the child device, without the item text", async () => {
    const { api, ch } = setup();
    ch.connect();
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() => expect(api.calls.start).toHaveLength(1));
    await waitFor(() =>
      expect(lastState(ch.sent)).toMatchObject({ status: "live", prompt: { itemId: "s1a" } }),
    );
    const state = lastState(ch.sent);
    expect(JSON.stringify(state)).not.toMatch(/"text"|C-0007/);
  });

  it("answers the child device's hello with the current state", () => {
    const { ch } = setup();
    ch.receive({ type: "hello" });
    expect(lastState(ch.sent)).toMatchObject({ status: "setup", prompt: null });
    expect(screen.getByTestId("link-status")).toHaveTextContent(
      /Child device connected|Connecting/,
    );
  });

  it("saves one-tap ratings and updates trials and % correct", async () => {
    const { api } = setup({
      session: {
        id: "sess",
        pairCode: "K7MP2Q",
        status: "live",
        currentStage: 1,
        currentItemId: "s1a",
        remarks: "",
        plannedItemIds: [],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Correct" }));
    fireEvent.click(screen.getByRole("button", { name: "Distortion" }));
    await waitFor(() => expect(api.calls.rate).toHaveLength(2));
    expect(api.calls.rate[0][0]).toMatchObject({ itemId: "s1a", stage: 1, rating: "correct" });
    expect(screen.getByTestId("stage-trials")).toHaveTextContent("2");
    expect(screen.getByTestId("stage-percent")).toHaveTextContent("50%");
  });

  it("removes a rating that failed to save and shows the error", async () => {
    const api = fakeApi();
    api.rate = async () => {
      throw new Error("Could not save the rating: offline");
    };
    setup({
      api,
      session: {
        id: "sess",
        pairCode: "K7MP2Q",
        status: "live",
        currentStage: 1,
        currentItemId: "s1a",
        remarks: "",
        plannedItemIds: [],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Correct" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("offline"));
    expect(screen.getByTestId("stage-trials")).toHaveTextContent("0");
  });

  it("advances the stage only after the SLP confirms", async () => {
    const { api } = setup({
      session: {
        id: "sess",
        pairCode: "K7MP2Q",
        status: "live",
        currentStage: 1,
        currentItemId: "s1a",
        remarks: "",
        plannedItemIds: [],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Advance stage" }));
    expect(api.calls.advanceStage).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.calls.advanceStage).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Advance stage" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, advance" }));
    await waitFor(() =>
      expect(api.calls.advanceStage?.[0][0]).toEqual({ from: 1, to: 2, slpId: "slp" }),
    );
    expect(screen.getByTestId("current-item")).toHaveTextContent("pa");
    expect(screen.getByText(/Items at stage 2/)).toBeInTheDocument();
  });

  it("never advances on its own, however many correct ratings", async () => {
    const { api } = setup({
      session: {
        id: "sess",
        pairCode: "K7MP2Q",
        status: "live",
        currentStage: 1,
        currentItemId: "s1a",
        remarks: "",
        plannedItemIds: [],
      },
    });
    for (let i = 0; i < 20; i++) fireEvent.click(screen.getByRole("button", { name: "Correct" }));
    await waitFor(() => expect(api.calls.rate).toHaveLength(20));
    expect(screen.getByTestId("stage-percent")).toHaveTextContent("100%");
    expect(api.calls.advanceStage).toBeUndefined();
    expect(screen.getByText(/Items at stage 1/)).toBeInTheDocument();
  });

  it("sends play and reward to the child device", () => {
    const { ch } = setup({
      session: {
        id: "sess",
        pairCode: "K7MP2Q",
        status: "live",
        currentStage: 2,
        currentItemId: "s2a",
        remarks: "",
        plannedItemIds: [],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Play model" }));
    fireEvent.click(screen.getByRole("button", { name: "Reward" }));
    expect(ch.sent.map((m) => m.type)).toEqual(expect.arrayContaining(["play", "reward"]));
    expect(ch.sent.find((m) => m.type === "play")).toMatchObject({ itemId: "s2a" });
  });

  it("ending saves unsaved remarks, ends the session, drafts the report and updates the prediction", async () => {
    const draftReport = vi.fn(async () => undefined);
    const updatePrediction = vi.fn(async () => undefined);
    const { api } = setup({
      session: {
        id: "sess",
        pairCode: "K7MP2Q",
        status: "live",
        currentStage: 1,
        currentItemId: "s1a",
        remarks: "",
        plannedItemIds: ["s1a"],
      },
      draftReport,
      updatePrediction,
    });
    fireEvent.change(screen.getByLabelText("Remarks"), { target: { value: "Good focus." } });
    fireEvent.click(screen.getByRole("button", { name: "End session" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, end session" }));
    await waitFor(() => expect(updatePrediction).toHaveBeenCalledWith("sess"));
    expect(draftReport).toHaveBeenCalledWith("sess");
    expect(api.calls.saveRemarks).toEqual([["Good focus."]]);
    expect(api.calls.end).toHaveLength(1);
  });

  describe("offline queue (section 6)", () => {
    const LIVE = {
      id: "sess",
      pairCode: "K7MP2Q",
      status: "live" as const,
      currentStage: 1,
      currentItemId: "s1a",
      remarks: "",
      plannedItemIds: [],
    };

    /** An API whose writes fail as if offline until `reconnect()`. */
    function flakyApi() {
      const api = fakeApi();
      let online = false;
      const saved: unknown[] = [];
      api.rate = async (t) => {
        if (!online) throw new OfflineError("Could not save the rating: no connection");
        saved.push(t);
      };
      api.setCurrent = async () => {
        if (!online) throw new OfflineError("Could not save the current item: no connection");
      };
      return { api, saved, reconnect: () => (online = true) };
    }

    it("keeps ratings made offline, shows the badge, and syncs when the connection returns", async () => {
      const { api, saved, reconnect } = flakyApi();
      const store = memoryRatingStore();
      setup({ api, session: LIVE, ratingStore: store });

      fireEvent.click(screen.getByRole("button", { name: "Correct" }));
      fireEvent.click(screen.getByRole("button", { name: "Omission" }));
      await waitFor(() =>
        expect(screen.getByTestId("sync-badge")).toHaveTextContent(
          "Offline, will sync · 2 ratings waiting",
        ),
      );
      expect(screen.getByTestId("stage-trials")).toHaveTextContent("2");
      expect(screen.getByTestId("stage-percent")).toHaveTextContent("50%");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(await store.all("sess")).toHaveLength(2);

      // Moving on to the next item still works offline.
      fireEvent.click(screen.getByRole("button", { name: "Next item" }));

      reconnect();
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      await waitFor(() => expect(screen.queryByTestId("sync-badge")).toBeNull());
      expect(saved).toEqual([
        expect.objectContaining({ itemId: "s1a", rating: "correct", ratedAt: expect.any(String) }),
        expect.objectContaining({ rating: "omission" }),
      ]);
      expect(await store.all("sess")).toEqual([]);
      expect(screen.getByTestId("stage-trials")).toHaveTextContent("2");
    });

    it("will not end the session while ratings are waiting", async () => {
      const { api } = flakyApi();
      const draftReport = vi.fn(async () => undefined);
      setup({ api, session: LIVE, ratingStore: memoryRatingStore(), draftReport });
      fireEvent.click(screen.getByRole("button", { name: "Correct" }));
      await waitFor(() => expect(screen.getByTestId("sync-badge")).toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: "End session" }));
      fireEvent.click(screen.getByRole("button", { name: "Yes, end session" }));
      await waitFor(() =>
        expect(screen.getByRole("alert")).toHaveTextContent("1 rating not synced yet"),
      );
      expect(api.calls.end).toBeUndefined();
      expect(draftReport).not.toHaveBeenCalled();
    });

    it("sends ratings left in browser storage from before a reload", async () => {
      const store = memoryRatingStore();
      await store.put({
        id: "left-1",
        sessionId: "sess",
        itemId: "s1a",
        stage: 1,
        rating: "correct",
        ratedAt: "2026-12-08T01:00:00.000Z",
      });
      const { api } = setup({ session: LIVE, ratingStore: store });
      await waitFor(() => expect(api.calls.rate).toHaveLength(1));
      expect(api.calls.rate[0][0]).toMatchObject({
        id: "left-1",
        ratedAt: "2026-12-08T01:00:00.000Z",
      });
      expect(screen.getByTestId("session-trials")).toHaveTextContent("1");
      expect(await store.all("sess")).toEqual([]);
    });
  });
});
