/**
 * Messages between the SLP device and the child device during a live session
 * (PRD section 6). Sent over a Supabase Realtime broadcast channel named by the
 * pair code. Payloads carry only what the mascot needs: no alias code, no
 * names, no notes, no item text (the child does not read).
 */
import type { MouthShape } from "@/lib/mascot/lipsync";

export const PAIR_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
export const LIVE_EVENT = "live";

export function channelName(pairCode: string): string {
  return `session:${pairCode}`;
}

export function normalisePairCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export type TongueViewKey =
  "bilabial-stop" | "alveolar-stop" | "velar-stop" | "alveolar-fricative" | (string & {});

export type Prompt = {
  itemId: string;
  stage: number;
  pictureUrl: string | null;
  clip: {
    /** null for placeholder clips with no audio file: the mouth still animates. */
    audioUrl: string | null;
    mouthTrack: { t: number; shape: MouthShape }[];
    tongueViewKey: TongueViewKey;
  };
};

export type SessionStatus = "setup" | "live" | "ended";

/** SLP → child */
export type SlpMessage =
  | { type: "state"; seq: number; status: SessionStatus; prompt: Prompt | null }
  | { type: "play"; seq: number; itemId: string }
  | { type: "reward"; seq: number };

/** Child → SLP */
export type ChildMessage = { type: "hello" } | { type: "ack"; seq: number };

export type LiveMessage = SlpMessage | ChildMessage;

/** Increasing sequence numbers, also across SLP page reloads. */
export function nextSeq(last: number, now: number = Date.now()): number {
  return Math.max(now, last + 1);
}

export type ChildState = {
  status: "connecting" | SessionStatus;
  prompt: Prompt | null;
  /** Increments each time the model should play. */
  playCount: number;
  /** Increments each time a reward should show. */
  rewardCount: number;
  lastSeq: number;
};

export const initialChildState: ChildState = {
  status: "connecting",
  prompt: null,
  playCount: 0,
  rewardCount: 0,
  lastSeq: 0,
};

/** Applies a message from the SLP device. Stale and out-of-order state is ignored. */
export function childReducer(state: ChildState, msg: LiveMessage): ChildState {
  switch (msg.type) {
    case "state":
      if (msg.seq <= state.lastSeq) return state;
      return { ...state, status: msg.status, prompt: msg.prompt, lastSeq: msg.seq };
    case "play":
      if (state.status !== "live" || msg.itemId !== state.prompt?.itemId) return state;
      return { ...state, playCount: state.playCount + 1 };
    case "reward":
      if (state.status !== "live") return state;
      return { ...state, rewardCount: state.rewardCount + 1 };
    default:
      return state;
  }
}

/** Rough runtime check for messages from the channel (anyone with the code can send). */
export function isLiveMessage(value: unknown): value is LiveMessage {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  switch (v.type) {
    case "hello":
      return true;
    case "ack":
    case "reward":
      return typeof v.seq === "number";
    case "play":
      return typeof v.seq === "number" && typeof v.itemId === "string";
    case "state":
      return (
        typeof v.seq === "number" &&
        (v.status === "setup" || v.status === "live" || v.status === "ended") &&
        (v.prompt === null || typeof v.prompt === "object")
      );
    default:
      return false;
  }
}
