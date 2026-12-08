"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { MascotFront } from "@/components/mascot/mascot-front";
import { TongueCutaway } from "@/components/mascot/tongue-cutaway";
import { useModelPlayback } from "@/components/mascot/use-model-playback";
import { useLiveChannel, type OpenChannel } from "@/lib/live/channel";
import { childReducer, initialChildState, type LiveMessage } from "@/lib/live/protocol";

/**
 * Child practice view (PRD F5). Pre-readers: no text to read, large targets,
 * pictures and sound only. Never asks for the microphone.
 */

const REWARD_MS = 2200;

export function ChildView({
  pairCode,
  openChannel,
}: {
  pairCode: string;
  openChannel?: OpenChannel;
}) {
  const [state, dispatch] = useReducer(childReducer, initialChildState);

  const onMessage = useCallback((msg: LiveMessage) => dispatch(msg), []);
  const { status: link, send } = useLiveChannel(pairCode, onMessage, openChannel);

  // Say hello whenever (re)connected, so the SLP device sends the current state.
  useEffect(() => {
    if (link === "connected") send({ type: "hello" });
  }, [link, send]);

  // Acknowledge each state change so the SLP device can show the sync delay.
  useEffect(() => {
    if (state.lastSeq) send({ type: "ack", seq: state.lastSeq });
  }, [state.lastSeq, send]);

  const { shape, playing, play, unlock, unlocked } = useModelPlayback(state.prompt);

  // Play once per "Play model" from the SLP, not again when the prompt changes.
  const handledPlay = useRef(0);
  useEffect(() => {
    if (state.playCount > handledPlay.current) {
      handledPlay.current = state.playCount;
      play();
    }
  }, [state.playCount, play]);

  const start = () => {
    unlock();
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  const live = state.status === "live" && state.prompt;

  return (
    <main
      id="main"
      tabIndex={-1}
      className="relative flex min-h-dvh flex-col items-center justify-center touch-manipulation overflow-hidden bg-sky-50 select-none focus:outline-none"
      data-status={state.status}
    >
      <LinkDot link={link} />

      {!unlocked ? (
        <button
          type="button"
          onClick={start}
          aria-label="Start"
          className="flex size-48 items-center justify-center rounded-full bg-teal-600 shadow-xl active:scale-95"
        >
          <svg viewBox="0 0 100 100" className="size-24" aria-hidden="true">
            <path d="M35 22 L80 50 L35 78 Z" fill="#ffffff" />
          </svg>
        </button>
      ) : live && state.prompt ? (
        <div className="flex w-full max-w-5xl flex-col items-center gap-6 px-6">
          <div className="grid w-full grid-cols-2 items-center gap-6">
            <button
              type="button"
              onClick={play}
              aria-label="Play"
              className="min-h-64 rounded-3xl bg-white p-4 shadow-md active:scale-[0.98]"
              data-testid="mascot"
            >
              <MascotFront shape={shape} className="mx-auto w-full max-w-sm" />
            </button>
            <div className="rounded-3xl bg-white p-4 shadow-md" data-testid="cutaway">
              <TongueCutaway
                viewKey={state.prompt.clip.tongueViewKey}
                active={playing}
                className="mx-auto w-full max-w-sm"
              />
            </div>
          </div>
          {state.prompt.pictureUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL */
            <img
              src={state.prompt.pictureUrl}
              alt=""
              className="max-h-56 rounded-2xl bg-white object-contain p-3 shadow-md"
              data-testid="picture"
            />
          ) : null}
        </div>
      ) : (
        <Waiting ended={state.status === "ended"} />
      )}

      {state.rewardCount > 0 ? <Reward key={state.rewardCount} /> : null}
    </main>
  );
}

function Waiting({ ended }: { ended: boolean }) {
  return (
    <div className="flex flex-col items-center gap-8" data-testid={ended ? "ended" : "waiting"}>
      <MascotFront mood={ended ? "happy" : "idle"} className="w-72 animate-bob" />
      {!ended ? (
        <div className="flex gap-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="size-5 rounded-full bg-teal-500 animate-waiting-dot"
              style={{ animationDelay: `${i * 0.2}s` }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

const STARS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  return {
    dx: `${Math.cos(angle) * 38}vmin`,
    dy: `${Math.sin(angle) * 38}vmin`,
    hue: (i * 30) % 360,
  };
});

/** Shows for REWARD_MS, then hides. Re-keyed for each reward from the SLP. */
function Reward() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setVisible(false), REWARD_MS);
    return () => clearTimeout(t);
  }, []);
  if (!visible) return null;
  return (
    <div className="pointer-events-none absolute inset-0" data-testid="reward" aria-hidden="true">
      <MascotFront
        mood="happy"
        className="absolute top-1/2 left-1/2 w-64 -translate-x-1/2 -translate-y-1/2 animate-bob"
      />
      {STARS.map((s, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className="absolute top-1/2 left-1/2 size-16 animate-reward-star"
          style={{
            ["--dx" as string]: s.dx,
            ["--dy" as string]: s.dy,
            animationDelay: `${(i % 3) * 0.1}s`,
          }}
        >
          <path
            d="M12 2 L14.9 8.6 L22 9.3 L16.6 14 L18.2 21 L12 17.3 L5.8 21 L7.4 14 L2 9.3 L9.1 8.6 Z"
            fill={`hsl(${s.hue} 90% 60%)`}
          />
        </svg>
      ))}
    </div>
  );
}

function LinkDot({ link }: { link: "connecting" | "connected" | "disconnected" }) {
  const color =
    link === "connected" ? "bg-green-500" : link === "connecting" ? "bg-amber-400" : "bg-red-500";
  return (
    <span
      className={`absolute top-4 right-4 size-3 rounded-full ${color}`}
      role="status"
      aria-label={`Connection: ${link}`}
      data-link={link}
    />
  );
}
