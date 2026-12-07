import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOUTH_SHAPES } from "@/lib/mascot/lipsync";
import { MascotFront } from "@/components/mascot/mascot-front";
import { TONGUE_VIEWS, TongueCutaway } from "@/components/mascot/tongue-cutaway";
import type { ChannelStatus, OpenChannel } from "@/lib/live/channel";
import type { LiveMessage, Prompt } from "@/lib/live/protocol";
import { ChildView } from "./child-view";

/** A fake realtime channel the test drives by hand. */
function fakeChannel() {
  const sent: LiveMessage[] = [];
  let deliver: (m: LiveMessage) => void = () => undefined;
  let setStatus: (s: ChannelStatus) => void = () => undefined;
  const open: OpenChannel = (_code, onMessage, onStatus) => {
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

const prompt: Prompt = {
  itemId: "item-1",
  stage: 3,
  pictureUrl: "https://x.test/pig.png",
  clip: { audioUrl: null, mouthTrack: [{ t: 0, shape: "A" }], tongueViewKey: "alveolar-stop" },
};

/** Visible text: everything except accessible names, which screen readers use. */
const visibleText = (el: HTMLElement) => el.textContent?.trim() ?? "";

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("ChildView (F5)", () => {
  it("starts with a tap target and no text to read", () => {
    const ch = fakeChannel();
    const { container } = render(<ChildView pairCode="K7MP2Q" openChannel={ch.open} />);
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(visibleText(container)).toBe("");
  });

  it("says hello when connected, then waits for the SLP", () => {
    const ch = fakeChannel();
    render(<ChildView pairCode="K7MP2Q" openChannel={ch.open} />);
    ch.connect();
    expect(ch.sent).toContainEqual({ type: "hello" });

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByTestId("waiting")).toBeInTheDocument();
  });

  it("follows the SLP: shows mascot, cutaway and picture, acknowledges, still with no text", () => {
    const ch = fakeChannel();
    const { container } = render(<ChildView pairCode="K7MP2Q" openChannel={ch.open} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    ch.receive({ type: "state", seq: 5, status: "live", prompt });

    expect(screen.getByTestId("mascot")).toBeInTheDocument();
    expect(screen.getByTestId("cutaway").querySelector("svg")).toHaveAttribute(
      "data-view",
      "alveolar-stop",
    );
    expect(screen.getByTestId("picture")).toHaveAttribute("src", "https://x.test/pig.png");
    expect(ch.sent).toContainEqual({ type: "ack", seq: 5 });
    expect(visibleText(container)).toBe("");
  });

  it("shows a reward when the SLP sends one, then hides it", () => {
    vi.useFakeTimers();
    const ch = fakeChannel();
    render(<ChildView pairCode="K7MP2Q" openChannel={ch.open} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    ch.receive({ type: "state", seq: 1, status: "live", prompt });
    ch.receive({ type: "reward", seq: 2 });
    expect(screen.getByTestId("reward")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByTestId("reward")).toBeNull();
    vi.useRealTimers();
  });

  it("goes back to a resting screen when the session ends", () => {
    const ch = fakeChannel();
    render(<ChildView pairCode="K7MP2Q" openChannel={ch.open} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    ch.receive({ type: "state", seq: 1, status: "live", prompt });
    ch.receive({ type: "state", seq: 2, status: "ended", prompt: null });
    expect(screen.getByTestId("ended")).toBeInTheDocument();
  });
});

describe("mascot sprites", () => {
  it("draws every Rhubarb mouth shape A–H and X", () => {
    for (const shape of MOUTH_SHAPES) {
      const { container, unmount } = render(<MascotFront shape={shape} />);
      const mouth = container.querySelector(`[data-shape="${shape}"]`);
      expect(mouth, shape).not.toBeNull();
      expect(mouth!.childElementCount, shape).toBeGreaterThan(0);
      unmount();
    }
  });

  it("has a cutaway for every seeded place of articulation", () => {
    for (const key of ["bilabial-stop", "alveolar-stop", "velar-stop", "alveolar-fricative"]) {
      expect(TONGUE_VIEWS[key], key).toBeDefined();
      const { container, unmount } = render(<TongueCutaway viewKey={key} active />);
      expect(container.querySelector("[data-contact]"), key).not.toBeNull();
      unmount();
    }
  });
});
